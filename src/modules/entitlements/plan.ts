/**
 * The plan is derived, never stored (PRD fondasi A.1): Premium while `premiumUntil` is in
 * the future, FREE when it is NULL or past. Pure, so the boundary is unit-testable without
 * a clock or a database.
 */
export type Plan = 'FREE' | 'PREMIUM';

/** "Lifetime" is a date like any other, so nothing downstream needs a special case. */
export const LIFETIME_UNTIL = new Date('2099-12-31T23:59:59+07:00');

export function planOf(premiumUntil: Date | null | undefined, now: Date): Plan {
  return premiumUntil && premiumUntil.getTime() > now.getTime() ? 'PREMIUM' : 'FREE';
}

const DAY_MS = 86_400_000;

/**
 * Where Premium ends after granting `days` more of it.
 *
 * Extends from whichever is later, now or the current end, so renewing early never costs
 * the user the days they had left (A.1 rule 4).
 */
export function extendPremium(current: Date | null, now: Date, days: number): Date {
  const from = current && current.getTime() > now.getTime() ? current : now;
  return new Date(from.getTime() + days * DAY_MS);
}
