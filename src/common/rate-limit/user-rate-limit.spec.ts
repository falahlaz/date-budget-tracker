import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ClockService } from '@/common/clock/clock.service';
import { AppException } from '@/common/errors';
import { UserRateLimitGuard } from './user-rate-limit';

describe('UserRateLimitGuard', () => {
  let now = 1_000_000;
  const clock = { now: () => new Date(now) } as unknown as ClockService;
  const reflector = new Reflector();
  jest
    .spyOn(reflector, 'getAllAndOverride')
    .mockReturnValue({ key: 'scan', limit: 3, windowMs: 60_000 });

  const contextFor = (user?: { id: number }) =>
    ({
      getHandler: () => undefined,
      getClass: () => undefined,
      switchToHttp: () => ({ getRequest: () => ({ user, ip: '10.0.0.1' }) }),
    }) as unknown as ExecutionContext;

  it('allows the limit, refuses one more with 429, and opens a new window after it', () => {
    const guard = new UserRateLimitGuard(reflector, clock);
    const alice = contextFor({ id: 1 });

    for (let index = 0; index < 3; index += 1) expect(guard.canActivate(alice)).toBe(true);
    expect(() => guard.canActivate(alice)).toThrow(AppException);

    now += 60_000;
    expect(guard.canActivate(alice)).toBe(true);
  });

  it('keeps a separate budget per account', () => {
    const guard = new UserRateLimitGuard(reflector, clock);

    for (let index = 0; index < 3; index += 1) guard.canActivate(contextFor({ id: 1 }));
    expect(() => guard.canActivate(contextFor({ id: 1 }))).toThrow(AppException);
    expect(guard.canActivate(contextFor({ id: 2 }))).toBe(true);
  });

  it('does not lock anyone out when the clock steps backwards', () => {
    const guard = new UserRateLimitGuard(reflector, clock);
    const alice = contextFor({ id: 1 });

    for (let index = 0; index < 3; index += 1) guard.canActivate(alice);
    now -= 5 * 60_000;
    expect(guard.canActivate(alice)).toBe(true);
  });
});
