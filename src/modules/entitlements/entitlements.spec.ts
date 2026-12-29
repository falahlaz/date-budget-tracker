import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ClockService } from '@/common/clock/clock.service';
import { AppException, errorCodeForStatus } from '@/common/errors';
import { EntitlementsService } from './entitlements.service';
import { FEATURES, QUOTA_FEATURES } from './features';
import { LIFETIME_UNTIL, extendPremium, planOf } from './plan';
import { resolveNewUntil } from './premium-grants.service';
import { PremiumGuard } from './premium.guard';
import { REQUIRES_PREMIUM_KEY } from './requires-premium.decorator';
import { nextPeriodStart } from './usage.service';

const NOW = new Date('2026-12-03T12:00:00+07:00');
const DAY = 86_400_000;
const clock = { now: () => NOW } as unknown as ClockService;

describe('planOf (PRD fondasi A.1)', () => {
  it('is FREE with no premium_until', () => {
    expect(planOf(null, NOW)).toBe('FREE');
    expect(planOf(undefined, NOW)).toBe('FREE');
  });

  it('is FREE once premium_until has passed, and at the exact instant it ends', () => {
    expect(planOf(new Date(NOW.getTime() - 1), NOW)).toBe('FREE');
    expect(planOf(new Date(NOW.getTime()), NOW)).toBe('FREE');
  });

  it('is PREMIUM while premium_until is in the future', () => {
    expect(planOf(new Date(NOW.getTime() + 1), NOW)).toBe('PREMIUM');
    expect(planOf(LIFETIME_UNTIL, NOW)).toBe('PREMIUM');
  });
});

describe('extendPremium (A.1 rule 4)', () => {
  it('starts from now when there is no running Premium', () => {
    expect(extendPremium(null, NOW, 30)).toEqual(new Date(NOW.getTime() + 30 * DAY));
    const expired = new Date(NOW.getTime() - 10 * DAY);
    expect(extendPremium(expired, NOW, 30)).toEqual(new Date(NOW.getTime() + 30 * DAY));
  });

  it('extends from the current end when renewing early, so no day is lost', () => {
    const end = new Date(NOW.getTime() + 5 * DAY);
    expect(extendPremium(end, NOW, 30)).toEqual(new Date(NOW.getTime() + 35 * DAY));
  });
});

describe('resolveNewUntil', () => {
  it('handles every kind of change', () => {
    expect(resolveNewUntil(null, NOW, { kind: 'lifetime' })).toEqual(LIFETIME_UNTIL);
    expect(resolveNewUntil(LIFETIME_UNTIL, NOW, { kind: 'revoke' })).toBeNull();
    const until = new Date(NOW.getTime() + DAY);
    expect(resolveNewUntil(null, NOW, { kind: 'until', until })).toEqual(until);
  });

  it('refuses a date that is not in the future, and a non-positive number of days', () => {
    expect(() => resolveNewUntil(null, NOW, { kind: 'until', until: NOW })).toThrow(AppException);
    expect(() => resolveNewUntil(null, NOW, { kind: 'extend', days: 0 })).toThrow(AppException);
    expect(() => resolveNewUntil(null, NOW, { kind: 'extend', days: 1.5 })).toThrow(AppException);
  });
});

describe('EntitlementsService', () => {
  const service = new EntitlementsService(clock);
  const free = { premiumUntil: null };
  const premium = { premiumUntil: new Date(NOW.getTime() + DAY) };

  it('reads the plan against the injected clock', () => {
    expect(service.planOf(free)).toBe('FREE');
    expect(service.planOf(premium)).toBe('PREMIUM');
  });

  it('gives free accounts the catalogue limit and Premium the Premium one', () => {
    expect(service.monthlyLimit(free, 'receipt_scan')).toBe(FEATURES.receipt_scan.freeMonthlyLimit);
    expect(service.monthlyLimit(premium, 'receipt_scan')).toBeNull();
  });

  it('answers 402 PREMIUM_REQUIRED naming the feature and the reason', () => {
    expect(() => service.assertPremium(premium, 'receipt_scan')).not.toThrow();

    try {
      service.assertPremium(free, 'receipt_scan');
      throw new Error('expected a throw');
    } catch (error) {
      expect(error).toBeInstanceOf(AppException);
      const exception = error as AppException;
      expect(exception.getStatus()).toBe(402);
      expect(exception.code).toBe('PREMIUM_REQUIRED');
      expect(exception.details).toEqual([
        { field: 'feature', constraint: 'receipt_scan' },
        { field: 'reason', constraint: 'NOT_PREMIUM' },
      ]);
    }
  });

  it('maps HTTP 402 to PREMIUM_REQUIRED in the error catalogue', () => {
    expect(errorCodeForStatus(402)).toBe('PREMIUM_REQUIRED');
  });
});

describe('PremiumGuard', () => {
  function contextFor(feature: string | undefined, user: object | undefined): ExecutionContext {
    const reflector = new Reflector();
    jest
      .spyOn(reflector, 'getAllAndOverride')
      .mockImplementation((key) => (key === REQUIRES_PREMIUM_KEY ? feature : undefined));
    const context = {
      getHandler: () => undefined,
      getClass: () => undefined,
      switchToHttp: () => ({ getRequest: () => ({ user }) }),
    } as unknown as ExecutionContext;
    guards.set(context, new PremiumGuard(reflector, new EntitlementsService(clock)));
    return context;
  }
  const guards = new Map<ExecutionContext, PremiumGuard>();
  const run = (context: ExecutionContext) => guards.get(context)!.canActivate(context);

  it('lets a route without @RequiresPremium through', () => {
    expect(run(contextFor(undefined, { premiumUntil: null }))).toBe(true);
  });

  it('refuses a free account with 402 and lets a Premium one through', () => {
    expect(() => run(contextFor('receipt_scan', { premiumUntil: null }))).toThrow(
      expect.objectContaining({ code: 'PREMIUM_REQUIRED' }) as Error,
    );
    expect(run(contextFor('receipt_scan', { premiumUntil: new Date(NOW.getTime() + DAY) }))).toBe(
      true,
    );
  });
});

describe('quota catalogue and periods', () => {
  it('lists every quota feature', () => {
    expect(QUOTA_FEATURES).toContain('receipt_scan');
  });

  it('resets on the first day of the following month, across a year end', () => {
    expect(nextPeriodStart('2026-12')).toBe('2027-01-01');
    expect(nextPeriodStart('2026-02')).toBe('2026-03-01');
    expect(nextPeriodStart('2026-09')).toBe('2026-10-01');
  });
});
