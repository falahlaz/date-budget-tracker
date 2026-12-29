import { SetMetadata, UseGuards, applyDecorators } from '@nestjs/common';
import { FeatureKey } from './features';
import { PremiumGuard } from './premium.guard';

export const REQUIRES_PREMIUM_KEY = 'requiresPremium';

/**
 * Locks a route (or a whole controller) to Premium accounts: anyone else gets 402
 * PREMIUM_REQUIRED naming `feature`.
 *
 * The guard is attached here rather than registered globally, so it always runs after the
 * global JwtAuthGuard has put the user on the request -- Nest runs global guards first and
 * route guards after, whatever order the modules happen to be imported in.
 */
export const RequiresPremium = (feature: FeatureKey) =>
  applyDecorators(SetMetadata(REQUIRES_PREMIUM_KEY, feature), UseGuards(PremiumGuard));
