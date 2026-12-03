import {
  CanActivate,
  ExecutionContext,
  Injectable,
  SetMetadata,
  UseGuards,
  applyDecorators,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { ClockService } from '@/common/clock/clock.service';
import { AuthenticatedUser } from '@/common/decorators/current-user.decorator';
import { AppException } from '@/common/errors';

export interface UserRateLimitOptions {
  /** Names the bucket, so two routes never share a budget by accident. */
  key: string;
  limit: number;
  windowMs: number;
}

const USER_RATE_LIMIT_KEY = 'userRateLimit';

/**
 * Per-account rate limit for expensive routes (PRD fondasi D.1 rule 6, C.2).
 *
 * Separate from the IP-based login throttler on purpose: @nestjs/throttler applies every
 * named throttler to every route that uses its guard, so adding a "scan" throttler there
 * would also start counting login attempts against it. This is a fixed window per
 * (key, user) kept in memory -- the app is one process, and losing the counts on restart
 * only ever errs towards letting someone through.
 */
export const UserRateLimit = (options: UserRateLimitOptions) =>
  applyDecorators(SetMetadata(USER_RATE_LIMIT_KEY, options), UseGuards(UserRateLimitGuard));

@Injectable()
export class UserRateLimitGuard implements CanActivate {
  private readonly windows = new Map<string, { startedAt: number; count: number }>();

  constructor(
    private readonly reflector: Reflector,
    private readonly clock: ClockService,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const options = this.reflector.getAllAndOverride<UserRateLimitOptions | undefined>(
      USER_RATE_LIMIT_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!options) return true;

    const request = context.switchToHttp().getRequest<Request & { user?: AuthenticatedUser }>();
    const who = request.user ? `user:${request.user.id}` : `ip:${request.ip}`;
    const bucket = `${options.key}:${who}`;
    const now = this.clock.now().getTime();

    const window = this.windows.get(bucket);

    // A window that "starts in the future" means the clock went backwards (an NTP step);
    // treat it as expired rather than locking the user out until the clock catches up.
    if (!window || now < window.startedAt || now - window.startedAt >= options.windowMs) {
      this.windows.set(bucket, { startedAt: now, count: 1 });
      this.sweep(now, options.windowMs);
      return true;
    }

    if (window.count >= options.limit) {
      throw AppException.tooManyRequests('too many requests, try again in a minute');
    }

    window.count += 1;
    return true;
  }

  /** Drops windows that have expired, so the map cannot grow without bound. */
  private sweep(now: number, windowMs: number): void {
    if (this.windows.size < 1000) return;
    for (const [bucket, window] of this.windows) {
      if (now < window.startedAt || now - window.startedAt >= windowMs) this.windows.delete(bucket);
    }
  }
}
