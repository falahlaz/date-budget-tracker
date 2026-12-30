import { compareCategories, monthTotals, periodsEndingAt } from './category-insight';

const row = (period: string, categoryId: number | null, amount: number) => ({
  period,
  categoryId,
  amount,
});

const BASELINE = ['2026-10', '2026-11', '2026-12'];

describe('periodsEndingAt', () => {
  it('crosses a year boundary, oldest first', () => {
    expect(periodsEndingAt('2027-01', 3, '2026-01')).toEqual(['2026-11', '2026-12', '2027-01']);
  });

  it('leaves out months from before the first transaction', () => {
    expect(periodsEndingAt('2026-12', 3, '2026-11')).toEqual(['2026-11', '2026-12']);
    expect(periodsEndingAt('2026-10', 3, '2026-11')).toEqual([]);
    expect(periodsEndingAt('2026-10', 3, null)).toEqual([]);
  });
});

describe('compareCategories', () => {
  const statusFor = (amount: number, past: number) =>
    compareCategories([row('2026-12', 1, past), row('2027-01', 1, amount)], '2027-01', BASELINE)[0]
      .status;

  it('is over from exactly 20% above the average', () => {
    expect(statusFor(120_000, 300_000)).toBe('OVER');
    expect(statusFor(119_999, 300_000)).toBe('NORMAL');
    expect(statusFor(50_000, 300_000)).toBe('NORMAL');
  });

  it('is new only when no baseline month had the category', () => {
    const withdrawals = [row('2026-09', 1, 50_000), row('2027-01', 1, 10_000)];
    expect(compareCategories(withdrawals, '2027-01', BASELINE)[0].status).toBe('NEW');
    expect(statusFor(10_000, 1)).toBe('OVER');
  });

  it('puts the biggest jump first and keeps uncategorised apart', () => {
    const withdrawals = [
      row('2026-11', 1, 900_000),
      row('2027-01', 1, 310_000),
      row('2027-01', 2, 60_000),
      row('2027-01', 2, 40_000),
      row('2027-01', null, 20_000),
    ];

    expect(compareCategories(withdrawals, '2027-01', BASELINE)).toEqual([
      { categoryId: 2, amount: 100_000, average: 0, difference: 100_000, status: 'NEW' },
      { categoryId: null, amount: 20_000, average: 0, difference: 20_000, status: 'NEW' },
      { categoryId: 1, amount: 310_000, average: 300_000, difference: 10_000, status: 'NORMAL' },
    ]);
  });

  it('says nothing without a baseline', () => {
    expect(compareCategories([row('2027-01', 1, 10_000)], '2027-01', [])).toEqual([]);
  });
});

describe('monthTotals', () => {
  it('keeps a month with no withdrawals as zero', () => {
    expect(
      monthTotals([row('2026-10', 1, 5_000), row('2026-10', 2, 7_000)], ['2026-10', '2026-11']),
    ).toEqual([
      { period: '2026-10', amount: 12_000 },
      { period: '2026-11', amount: 0 },
    ]);
  });
});
