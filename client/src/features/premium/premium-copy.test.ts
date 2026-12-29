import { describe, expect, it } from 'vitest';
import { ApiError } from '@/lib/api';
import { premiumUntilLabel } from './plan-badge';
import {
  GENERIC_PAYWALL,
  PAYWALL_COPY,
  formatPremiumUntil,
  formatResetDay,
  paywallCopy,
  remainingQuota,
} from './premium-copy';

describe('premium copy', () => {
  it('formats the end of Premium as a WIB calendar date', () => {
    // 16:59:59Z is 23:59:59 WIB the same day; 17:00Z is already the next day in Jakarta.
    expect(formatPremiumUntil('2027-06-30T16:59:59.000Z')).toBe('30 Juni 2027');
    expect(formatPremiumUntil('2027-06-30T17:00:00.000Z')).toBe('1 Juli 2027');
  });

  it('reads the 2099 lifetime marker as "Seumur hidup"', () => {
    expect(formatPremiumUntil('2099-12-31T16:59:59.000Z')).toBe('Seumur hidup');
    expect(premiumUntilLabel('2099-12-31T16:59:59.000Z')).toBe('Seumur hidup');
    expect(premiumUntilLabel('2027-06-30T16:59:59.000Z')).toBe('s.d. 30 Juni 2027');
  });

  it('formats the quota reset day', () => {
    expect(formatResetDay('2027-01-01')).toBe('1 Januari');
  });

  it('counts what is left, never below zero, and nothing for unlimited', () => {
    expect(remainingQuota({ used: 3, limit: 10 })).toBe(7);
    expect(remainingQuota({ used: 12, limit: 10 })).toBe(0);
    expect(remainingQuota({ used: 40, limit: null })).toBeNull();
  });

  it('picks the paywall copy by feature, with a generic fallback', () => {
    expect(paywallCopy('receipt_scan')).toBe(PAYWALL_COPY.receipt_scan);
    expect(paywallCopy('something_new')).toBe(GENERIC_PAYWALL);
    expect(paywallCopy(undefined)).toBe(GENERIC_PAYWALL);
  });
});

describe('ApiError and 402', () => {
  it('reads the feature and the reason out of details', () => {
    const error = new ApiError(402, 'PREMIUM_REQUIRED', 'quota used up', [
      { field: 'feature', constraint: 'receipt_scan' },
      { field: 'reason', constraint: 'QUOTA_EXCEEDED' },
    ]);

    expect(error.isPremiumRequired).toBe(true);
    expect(error.premiumFeature).toBe('receipt_scan');
    expect(error.premiumReason).toBe('QUOTA_EXCEEDED');
    expect(new ApiError(422, 'VALIDATION_ERROR', 'x').isPremiumRequired).toBe(false);
  });
});
