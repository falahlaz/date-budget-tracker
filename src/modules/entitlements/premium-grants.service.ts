import { Injectable } from '@nestjs/common';
import { PremiumGrantSource } from '@prisma/client';
import { ClockService } from '@/common/clock/clock.service';
import { AppException } from '@/common/errors';
import { PrismaService } from '@/prisma/prisma.service';
import { LIFETIME_UNTIL, extendPremium } from './plan';

export type PremiumChange =
  | { kind: 'extend'; days: number }
  | { kind: 'until'; until: Date }
  | { kind: 'lifetime' }
  | { kind: 'revoke' };

export interface PremiumChangeResult {
  userId: number;
  email: string;
  previousUntil: Date | null;
  newUntil: Date | null;
}

/**
 * The only writer of `users.premium_until` (PRD fondasi A.1 rule 3).
 *
 * Every change lands together with its `premium_grants` row in one DB transaction, so the
 * audit trail can never miss a change or record one that did not happen. Today the CLI is
 * the only caller (source MANUAL); the payment gateway will be the second (PAYMENT).
 */
@Injectable()
export class PremiumGrantsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: ClockService,
  ) {}

  async change(
    email: string,
    change: PremiumChange,
    source: PremiumGrantSource,
    note?: string,
  ): Promise<PremiumChangeResult> {
    const now = this.clock.now();

    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({ where: { email: email.toLowerCase() } });

      if (!user) {
        throw AppException.notFound(`no user with email ${email}`);
      }

      const newUntil = resolveNewUntil(user.premiumUntil, now, change);

      await tx.user.update({ where: { id: user.id }, data: { premiumUntil: newUntil } });
      await tx.premiumGrant.create({
        data: {
          userId: user.id,
          source,
          previousUntil: user.premiumUntil,
          newUntil,
          note: note?.slice(0, 255) ?? null,
        },
      });

      return { userId: user.id, email: user.email, previousUntil: user.premiumUntil, newUntil };
    });
  }

  history(userId: number) {
    return this.prisma.premiumGrant.findMany({
      where: { userId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
  }
}

export function resolveNewUntil(
  current: Date | null,
  now: Date,
  change: PremiumChange,
): Date | null {
  switch (change.kind) {
    case 'extend':
      if (!Number.isInteger(change.days) || change.days < 1) {
        throw AppException.validation('days must be a whole number of at least 1');
      }
      return extendPremium(current, now, change.days);
    case 'until':
      if (change.until.getTime() <= now.getTime()) {
        throw AppException.validation('until must be in the future; use revoke to end Premium');
      }
      return change.until;
    case 'lifetime':
      return LIFETIME_UNTIL;
    case 'revoke':
      return null;
  }
}
