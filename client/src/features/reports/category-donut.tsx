import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/feedback';
import { SectionHead } from '@/components/ui/section';
import { cn } from '@/lib/cn';
import { formatCompactRupiah, formatRupiah } from '@/lib/format';
import type { CategoryBreakdown } from '@/types/api';

/** How many legend rows show before "Lihat semua". The donut always draws every slice. */
const CATEGORY_LEGEND_PREVIEW = 5;

/** Target of the toggle's aria-controls. One donut per screen, so a literal id is safe. */
const CATEGORY_LEGEND_ID = 'category-legend';

const CATEGORY_LEGEND_ROW = 'grid grid-cols-[9px_1fr_auto] items-center gap-2.5 text-[12.5px]';

/**
 * Spend by category (PRD 9.5, item 4) -- the answer to goal G1. Shared by both wallet
 * types' month screens.
 *
 * Category colours are user-owned (PRD 7.4), so the chart cannot guarantee they are
 * distinguishable to a colourblind reader. Identity therefore never rests on the fill:
 * every slice is named with its amount and share in the legend beside it, and the segments
 * are separated by a surface-coloured gap.
 */
export function CategoryDonut({
  title,
  emptyTitle,
  rows,
  total,
  period,
}: {
  title: string;
  emptyTitle: string;
  rows: readonly CategoryBreakdown[];
  total: number;
  period: string;
}) {
  // Sits above the empty-state return because a hook cannot follow a conditional return.
  const [showAll, setShowAll] = useState(false);

  if (rows.length === 0) {
    return (
      <section className="mb-7">
        <SectionHead title={title} />
        <EmptyState title={emptyTitle} />
      </section>
    );
  }

  // The server returns byCategory amount-desc with "Tanpa kategori" pinned last (PRD 6.18),
  // so the head of the list is already "the biggest few" -- nothing to sort here.
  const canTruncate = rows.length > CATEGORY_LEGEND_PREVIEW;
  const legendRows = showAll
    ? rows
    : rows.slice(0, CATEGORY_LEGEND_PREVIEW);
  const hiddenAmount = rows
    .slice(CATEGORY_LEGEND_PREVIEW)
    .reduce((sum, slice) => sum + slice.amount, 0);

  return (
    <section className="mb-7">
      <SectionHead
        title={title}
        action={
          <span className="tabular font-mono text-xs text-ink-2">
            {formatCompactRupiah(total)}
          </span>
        }
      />

      {/* The legend is taller than the 132px donut once its rows are tap targets, so the
          chart stays centred against it rather than hanging off the top. */}
      <div className="flex items-center gap-5">
        <div className="h-[132px] w-[132px] shrink-0">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={[...rows]}
                dataKey="amount"
                nameKey="name"
                innerRadius="62%"
                outerRadius="92%"
                paddingAngle={2}
                stroke="var(--bg)"
                strokeWidth={2}
                isAnimationActive={false}
              >
                {rows.map((slice) => (
                  <Cell key={slice.categoryId ?? 'none'} fill={slice.color} />
                ))}
              </Pie>
              <Tooltip
                formatter={(value: number, name: string) => [formatRupiah(value), name]}
                contentStyle={{
                  borderRadius: 14,
                  border: '1px solid var(--border)',
                  background: 'var(--surface)',
                  color: 'var(--text)',
                  fontSize: 12,
                  boxShadow: 'var(--sh-md)',
                }}
                itemStyle={{ color: 'var(--text)' }}
              />
            </PieChart>
          </ResponsiveContainer>
        </div>

        {/* No gap: every row is its own 44px tap target, which already spaces the list. */}
        <ul id={CATEGORY_LEGEND_ID} className="flex min-w-0 flex-1 flex-col">
          {legendRows.map((slice) => {
            const content = (
              <>
                <span
                  aria-hidden
                  className="h-[9px] w-[9px] shrink-0 rounded-[2px]"
                  style={{ backgroundColor: slice.color }}
                />
                <span className="truncate text-ink-2">{slice.name}</span>
                <span className="shrink-0 text-right">
                  <span className="tabular block font-mono text-[11.5px] text-ink">
                    {formatCompactRupiah(slice.amount)}
                  </span>
                  <span className="tabular block font-mono text-xs text-ink-3">
                    {Math.round(slice.share * 100)}%
                  </span>
                </span>
              </>
            );

            return (
              <li key={slice.categoryId ?? 'none'}>
                {slice.categoryId !== null ? (
                  <Link
                    to={`/expenses?period=${period}&categoryId=${slice.categoryId}`}
                    data-tap
                    className={cn(
                      CATEGORY_LEGEND_ROW,
                      '-mx-2 rounded-sm px-2 transition-colors duration-[var(--t-fast)] ease-out active:bg-surface-2',
                    )}
                  >
                    {content}
                  </Link>
                ) : (
                  // Riwayat cannot express "no category", so this row does not pretend to be
                  // a link. It keeps the 44px the links get from index.css so the list is even.
                  <div className={cn(CATEGORY_LEGEND_ROW, 'min-h-11 px-2')}>{content}</div>
                )}
              </li>
            );
          })}
        </ul>
      </div>

      {canTruncate ? (
        <Button
          variant="secondary"
          onClick={() => setShowAll((open) => !open)}
          aria-expanded={showAll}
          aria-controls={CATEGORY_LEGEND_ID}
          className="mt-3 w-full text-xs font-medium"
        >
          {/* The collapsed rows still count towards the total in the section head, so the
              label carries what they add up to -- otherwise the column reads as wrong. */}
          {showAll
            ? 'Ciutkan'
            : `Lihat semua (${rows.length}) · +${formatCompactRupiah(hiddenAmount)}`}
        </Button>
      ) : null}
    </section>
  );
}
