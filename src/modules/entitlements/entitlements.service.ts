import { Injectable } from '@nestjs/common';
import { ClockService } from '@/common/clock/clock.service';
import { AppException } from '@/common/errors';
import { FEATURES, FeatureKey } from './features';
import { Plan, planOf } from './plan';

/** The one field a plan decision needs; AuthenticatedUser and the Prisma User both have it. */
export interface HasPremiumUntil {
  premiumUntil: Date | null;
}

@Injectable()
export class EntitlementsService {
  constructor(private readonly clock: ClockService) {}

  planOf(user: HasPremiumUntil): Plan {
    return planOf(user.premiumUntil, this.clock.now());
  }

  isPremium(user: HasPremiumUntil): boolean {
    return this.planOf(user) === 'PREMIUM';
  }

  /** Throws 402 PREMIUM_REQUIRED / NOT_PREMIUM unless the user is Premium right now. */
  assertPremium(user: HasPremiumUntil, feature: FeatureKey): void {
    if (!this.isPremium(user)) {
      throw AppException.premiumRequired(feature, 'NOT_PREMIUM', `${feature} is a Premium feature`);
    }
  }

  /** This month's limit for a metered feature; `null` means unlimited. */
  monthlyLimit(user: HasPremiumUntil, feature: FeatureKey): number | null {
    const definition = FEATURES[feature];

    if (definition.kind !== 'quota') {
      return null;
    }

    return this.isPremium(user) ? definition.premiumMonthlyLimit : definition.freeMonthlyLimit;
  }
}
