import { Link } from 'react-router-dom';
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Meter } from '@/components/ui/feedback';
import { SectionHead } from '@/components/ui/section';
import { cn } from '@/lib/cn';
import { formatCompactRupiah, formatPeriodLong, formatPeriodShort, formatRupiah } from '@/lib/format';
import type { CategoryInsight, SavingsMonthReport } from '@/types/api';

/**
 * This month's categories against their own recent average.
 *
 * The status comes from the server and always ships as a word, never as a bar colour
 * alone. All bars share one scale so their lengths compare across rows.
 */
export function CategoryInsights({ report }: { report: SavingsMonthReport }) {
  if (report.withdrawalsByCategory.length === 0) return null;

  if (report.baselineMonths === 0) {
    return (
      <section className="mb-7">
        <SectionHead title="Dibanding biasanya" />
        <p className="text-[12.5px] text-ink-3">
          Belum ada bulan sebelumnya buat dibandingin. Mulai bulan depan di sini kelihatan
          kategori mana yang naik atau baru muncul.
        </p>
      </section>
    );
  }

  const categories = new Map(report.withdrawalsByCategory.map((row) => [row.categoryId, row]));
  const scale = Math.max(
    ...report.categoryInsights.map((row) => Math.max(row.amount, row.average)),
  );

  return (
    <section className="mb-7">
      <SectionHead title="Dibanding biasanya" />
      <p className="-mt-1.5 mb-2 text-[11.5px] text-ink-3">
        Garis tegak = rata-rata {report.baselineMonths} bulan sebelumnya.
      </p>
      <ul className="divide-y divide-line">
        {report.categoryInsights.map((row) => {
          const content = (
            <>
              <span className="flex items-center gap-2">
                <span className="min-w-0 truncate text-[13.5px] font-medium text-ink">
                  {categories.get(row.categoryId)?.name}
                </span>
                <StatusBadge status={row.status} />
                <span className="tabular ml-auto shrink-0 font-mono text-[13px] font-medium text-ink">
                  {formatRupiah(row.amount)}
                </span>
              </span>
              <Meter
                value={row.amount}
                max={scale}
                markerRatio={row.average / scale}
                fillClassName={row.status === 'OVER' ? 'bg-neg' : 'bg-accent'}
                className="my-2.5"
              />
              <span className="block text-[11.5px] text-ink-3">
                {describe(row, report.baselineMonths)}
              </span>
            </>
          );

          return (
            <li key={row.categoryId ?? 'none'}>
              {row.categoryId !== null ? (
                <Link
                  to={`/expenses?period=${report.period}&categoryId=${row.categoryId}`}
                  data-tap
                  className="-mx-2 block rounded-sm px-2 py-3 transition-colors duration-[var(--t-fast)] ease-out active:bg-surface-2"
                >
                  {content}
                </Link>
              ) : (
                <div className="py-3">{content}</div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function describe(row: CategoryInsight, months: number): string {
  if (row.status === 'NEW') return `Nggak ada di ${months} bulan sebelumnya`;

  const usual = `biasanya ${formatCompactRupiah(row.average)}/bulan`;
  if (row.difference === 0) return `Sama kayak biasanya · ${usual}`;

  const direction = row.difference > 0 ? 'di atas' : 'di bawah';
  return `${formatCompactRupiah(Math.abs(row.difference))} ${direction} rata-rata · ${usual}`;
}

function StatusBadge({ status }: { status: CategoryInsight['status'] }) {
  if (status === 'NORMAL') return null;

  return (
    <span
      className={cn(
        'shrink-0 rounded-xs px-1.5 py-0.5 font-mono text-[11px]',
        status === 'OVER' ? 'bg-neg-soft text-neg' : 'bg-accent-soft text-accent-ink',
      )}
    >
      {status === 'OVER' ? 'Lebih boros' : 'Baru muncul'}
    </span>
  );
}

/** `3,71 jt`. Recharts wraps a label at its spaces to fit the bar, so they cannot break. */
function barLabel(value: number): string {
  return value > 0 ? formatCompactRupiah(value).replace('Rp ', '').replace(/ /g, '\u00a0') : '';
}

/** Withdrawn per month. One bar is not a trend, so it waits for a second month. */
export function WithdrawalTrend({ report }: { report: SavingsMonthReport }) {
  const data = report.withdrawalTrend;
  if (data.length < 2 || data.every((month) => month.amount === 0)) return null;

  return (
    <section className="mb-7">
      <SectionHead title="Penarikan per bulan" />
      <div className="h-44 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ left: 0, right: 0, top: 20, bottom: 0 }}>
            <XAxis
              dataKey="period"
              axisLine={{ stroke: 'var(--border)' }}
              tickLine={false}
              interval={0}
              tickFormatter={(period: string) => formatPeriodShort(period).slice(0, 3)}
              tick={{ fill: 'var(--text-2)', fontSize: 12 }}
            />
            <YAxis hide />
            <Tooltip
              cursor={{ fill: 'var(--surface-2)' }}
              labelFormatter={(period: string) => formatPeriodLong(period)}
              formatter={(value: number) => [formatRupiah(value), 'Penarikan']}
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
            <Bar
              dataKey="amount"
              radius={[4, 4, 0, 0]}
              maxBarSize={24}
              isAnimationActive={false}
              label={{
                position: 'top',
                formatter: barLabel,
                fill: 'var(--text-2)',
                fontSize: 11,
              }}
            >
              {data.map((month) => (
                <Cell
                  key={month.period}
                  fill={month.period === report.period ? 'var(--accent)' : 'var(--border-strong)'}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-2 text-[11px] text-ink-3">
        Pindah ke dompet lain dan pinjaman ke orang nggak dihitung di sini.
      </p>
    </section>
  );
}
