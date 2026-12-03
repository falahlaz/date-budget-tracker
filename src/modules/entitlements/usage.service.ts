import { Injectable } from '@nestjs/common';
import { ClockService } from '@/common/clock/clock.service';
import { AppException } from '@/common/errors';
import { PrismaService } from '@/prisma/prisma.service';
import { EntitlementsService, HasPremiumUntil } from './entitlements.service';
import { QUOTA_FEATURES, QuotaFeatureKey } from './features';

export interface QuotaSnapshot {
  used: number;
  /** `null` means unlimited. */
  limit: number | null;
  /** First day of the next period, `YYYY-MM-DD`: when `used` goes back to 0. */
  resetsOn: string;
}

/** One unit of quota taken for one attempt. Released if the attempt fails. */
export interface Reservation {
  feature: QuotaFeatureKey;
  period: string;
  snapshot: QuotaSnapshot;
}

/** `YYYY-MM` -> first day of the following month, `YYYY-MM-DD`. */
export function nextPeriodStart(period: string): string {
  const [year, month] = period.split('-').map(Number);
  const next = month === 12 ? { year: year + 1, month: 1 } : { year, month: month + 1 };
  return `${next.year}-${String(next.month).padStart(2, '0')}-01`;
}

/**
 * Monthly usage counters for metered features (PRD fondasi D.1).
 *
 * A quota is RESERVED before the work runs and RELEASED if the work fails, so a user only
 * pays for attempts that produced something. The period is the calendar month in APP_TZ,
 * which is what makes the counter reset on the 1st with no job to run.
 */
@Injectable()
export class UsageService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: ClockService,
    private readonly entitlements: EntitlementsService,
  ) {}

  async snapshot(
    user: HasPremiumUntil & { id: number },
    feature: QuotaFeatureKey,
  ): Promise<QuotaSnapshot> {
    const period = this.clock.currentPeriod();
    const row = await this.prisma.usageCounter.findUnique({
      where: { userId_feature_period: { userId: user.id, feature, period } },
      select: { used: true },
    });

    return {
      used: row?.used ?? 0,
      limit: this.entitlements.monthlyLimit(user, feature),
      resetsOn: nextPeriodStart(period),
    };
  }

  async snapshotAll(
    user: HasPremiumUntil & { id: number },
  ): Promise<{ period: string; resetsOn: string; features: Record<string, QuotaSnapshot> }> {
    const period = this.clock.currentPeriod();
    const entries = await Promise.all(
      QUOTA_FEATURES.map(async (feature) => [feature, await this.snapshot(user, feature)] as const),
    );

    return {
      period,
      resetsOn: nextPeriodStart(period),
      features: Object.fromEntries(
        entries.map(([feature, { used, limit }]) => [feature, { used, limit }]),
      ) as Record<string, QuotaSnapshot>,
    };
  }

  /**
   * Takes one unit, or throws 402 PREMIUM_REQUIRED / QUOTA_EXCEEDED.
   *
   * The increment and the check share one DB transaction. The increment takes the row lock,
   * so a second concurrent reservation waits for the first to commit or roll back before it
   * reads the count -- two requests racing for the last unit can never both pass, and can
   * never both fail. A refused reservation is simply rolled back; nothing to undo.
   *
   * Premium accounts are counted too (with no limit), so usage is measurable either way.
   */
  async reserve(
    user: HasPremiumUntil & { id: number },
    feature: QuotaFeatureKey,
  ): Promise<Reservation> {
    const period = this.clock.currentPeriod();
    const limit = this.entitlements.monthlyLimit(user, feature);

    const used = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`
        INSERT INTO usage_counters (user_id, feature, period, used, updated_at)
        VALUES (${user.id}, ${feature}, ${period}, 1, CURRENT_TIMESTAMP)
        ON DUPLICATE KEY UPDATE used = used + 1, updated_at = CURRENT_TIMESTAMP`;

      const [row] = await tx.$queryRaw<{ used: number | bigint }[]>`
        SELECT used FROM usage_counters
        WHERE user_id = ${user.id} AND feature = ${feature} AND period = ${period}`;
      const count = Number(row.used);

      if (limit !== null && count > limit) {
        throw AppException.premiumRequired(
          feature,
          'QUOTA_EXCEEDED',
          `${feature} quota for ${period} is used up (${limit} per month)`,
        );
      }

      return count;
    });

    return { feature, period, snapshot: { used, limit, resetsOn: nextPeriodStart(period) } };
  }

  /**
   * Gives back a reservation whose work failed.
   *
   * Uses the reservation's own period, not today's, so a scan that fails just after midnight
   * on the 1st refunds the month it was charged to. Never goes below zero.
   */
  async release(userId: number, reservation: Reservation): Promise<void> {
    await this.prisma.$executeRaw`
      UPDATE usage_counters
      SET used = used - 1, updated_at = CURRENT_TIMESTAMP
      WHERE user_id = ${userId} AND feature = ${reservation.feature}
        AND period = ${reservation.period} AND used > 0`;
  }
}
