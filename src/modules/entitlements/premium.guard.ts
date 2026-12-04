import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { AuthenticatedUser } from '@/common/decorators/current-user.decorator';
import { AppException } from '@/common/errors';
import { EntitlementsService } from './entitlements.service';
import { FeatureKey } from './features';
import { REQUIRES_PREMIUM_KEY } from './requires-premium.decorator';

/**
 * Enforces @RequiresPremium. No extra query: JwtStrategy already re-reads the user on every
 * request, and `premiumUntil` comes along with it.
 */
@Injectable()
export class PremiumGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly entitlements: EntitlementsService,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const feature = this.reflector.getAllAndOverride<FeatureKey | undefined>(REQUIRES_PREMIUM_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!feature) return true;

    const user = context.switchToHttp().getRequest<Request & { user?: AuthenticatedUser }>().user;

    if (!user) {
      // Unreachable behind JwtAuthGuard; a @Public route cannot be Premium-only.
      throw AppException.unauthorized('a valid access token is required');
    }

    this.entitlements.assertPremium(user, feature);
    return true;
  }
}
