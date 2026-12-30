import { assertPeriod, previousPeriod } from '@/modules/reports/engine/calendar';

/**
 * "Which category ran over this month, and which one was never here before?"
 *
 * A savings wallet has no per-category budget to be over, so the yardstick is its own
 * recent past: the average of the months just before the one on screen.
 *
 * Pure, like everything else in this directory.
 */

/** How many months before the reported one make up "biasanya". */
export const BASELINE_MONTHS = 3;
/** Months in the trend chart, the reported one included. */
export const TREND_MONTHS = 6;
/** At or above this percentage of the average, a category counts as over. */
export const OVER_THRESHOLD_PERCENT = 120;

export interface InsightWithdrawal {
  period: string;
  amount: number;
  categoryId: number | null;
}

/** NEW: nothing in any baseline month. OVER: well above the average. */
export type CategoryInsightStatus = 'NEW' | 'OVER' | 'NORMAL';

export interface CategoryInsight {
  categoryId: number | null;
  amount: number;
  /** FLOOR(baseline total / baseline months). */
  average: number;
  /** `amount - average`; negative when the month is below it. */
  difference: number;
  status: CategoryInsightStatus;
}

export interface MonthTotal {
  period: string;
  amount: number;
}

/**
 * The `count` months ending at `period`, oldest first, minus any from before the wallet
 * had its first transaction. Those are not months of zero withdrawals: counting them would
 * drag the average down and flag everything in a young wallet as over.
 */
export function periodsEndingAt(
  period: string,
  count: number,
  firstPeriod: string | null,
): string[] {
  assertPeriod(period);
  if (firstPeriod === null) return [];

  const periods: string[] = [];
  for (let cursor = period; periods.length < count && cursor >= firstPeriod;) {
    periods.unshift(cursor);
    cursor = previousPeriod(cursor);
  }
  return periods;
}

/**
 * Every category withdrawn from in `period`, measured against `baseline`, with the biggest
 * jump first. Empty when there is no baseline: without a past, "new" would be true of
 * every category and mean nothing.
 */
export function compareCategories(
  withdrawals: readonly InsightWithdrawal[],
  period: string,
  baseline: readonly string[],
): CategoryInsight[] {
  if (baseline.length === 0) return [];

  const current = totalsByCategory(withdrawals.filter((row) => row.period === period));
  const past = totalsByCategory(withdrawals.filter((row) => baseline.includes(row.period)));

  return [...current.entries()]
    .map(([categoryId, amount]) => {
      const pastTotal = past.get(categoryId) ?? 0;
      const average = Math.floor(pastTotal / baseline.length);

      return {
        categoryId,
        amount,
        average,
        difference: amount - average,
        status: statusOf(amount, pastTotal, average),
      };
    })
    .sort((a, b) => b.difference - a.difference || b.amount - a.amount);
}

/** Withdrawn per month, with a real zero for a month that had none. */
export function monthTotals(
  withdrawals: readonly InsightWithdrawal[],
  periods: readonly string[],
): MonthTotal[] {
  return periods.map((period) => ({
    period,
    amount: withdrawals
      .filter((row) => row.period === period)
      .reduce((total, row) => total + row.amount, 0),
  }));
}

function statusOf(amount: number, pastTotal: number, average: number): CategoryInsightStatus {
  if (pastTotal === 0) return 'NEW';
  return amount * 100 >= average * OVER_THRESHOLD_PERCENT ? 'OVER' : 'NORMAL';
}

function totalsByCategory(rows: readonly InsightWithdrawal[]): Map<number | null, number> {
  const totals = new Map<number | null, number>();
  for (const row of rows) {
    totals.set(row.categoryId, (totals.get(row.categoryId) ?? 0) + row.amount);
  }
  return totals;
}
