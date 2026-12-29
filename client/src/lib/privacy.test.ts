import { afterEach, describe, expect, it } from 'vitest';
import { formatAmount, formatCompactRupiah, formatRupiah } from './format';
import { amountsHidden, setAmountsHidden } from './privacy';

describe('hide amounts', () => {
  afterEach(() => setAmountsHidden(false));

  it('masks every amount formatter while on', () => {
    setAmountsHidden(true);
    expect(formatRupiah(1_250_000)).toBe('Rp •••••');
    expect(formatCompactRupiah(-2_100_000)).toBe('Rp •••••');
    expect(formatAmount(850_000)).toBe('•••••');
  });

  it('persists the choice and shows amounts again when off', () => {
    setAmountsHidden(true);
    expect(localStorage.getItem('budget-tracker-hide-amounts')).toBe('1');
    setAmountsHidden(false);
    expect(amountsHidden()).toBe(false);
    expect(localStorage.getItem('budget-tracker-hide-amounts')).toBeNull();
    expect(formatRupiah(1_250_000)).toBe('Rp 1.250.000');
  });
});
