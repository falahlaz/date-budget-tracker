/**
 * Every feature that can be locked behind Premium, and its limits (PRD fondasi A.2).
 *
 * One file on purpose: what a free account gets and what Premium adds should be readable in
 * one place, and changing a limit should be an edit here, never a migration.
 *
 * - `quota`: metered per calendar month in APP_TZ. A `null` limit means unlimited.
 * - `premium_only`: on or off. Guarded with @RequiresPremium.
 */
export type FeatureDefinition =
  | { kind: 'quota'; freeMonthlyLimit: number; premiumMonthlyLimit: number | null }
  | { kind: 'premium_only' };

export const FEATURES = {
  /** Receipt OCR: the one feature whose cost grows with every user (PRD fondasi D). */
  receipt_scan: { kind: 'quota', freeMonthlyLimit: 10, premiumMonthlyLimit: null },
} as const satisfies Record<string, FeatureDefinition>;

export type FeatureKey = keyof typeof FEATURES;

export type QuotaFeatureKey = {
  [K in FeatureKey]: (typeof FEATURES)[K] extends { kind: 'quota' } ? K : never;
}[FeatureKey];

export const QUOTA_FEATURES = (Object.keys(FEATURES) as FeatureKey[]).filter(
  (key): key is QuotaFeatureKey => FEATURES[key].kind === 'quota',
);

export function isFeatureKey(value: string): value is FeatureKey {
  return Object.prototype.hasOwnProperty.call(FEATURES, value);
}
