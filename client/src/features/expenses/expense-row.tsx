import { ArrowDownLeft, HandCoins, ImageIcon } from 'lucide-react';
import { Link } from 'react-router-dom';
import { CategoryIcon } from '@/components/ui/category-icon';
import { cn } from '@/lib/cn';
import { formatDayShort, formatRupiah } from '@/lib/format';
import { PAYMENT_METHOD_LABELS, type Transaction } from '@/types/api';

/**
 * One row in any expense list (PRD 9.2, S5).
 *
 * The place name is the headline because that is what the user actually remembers about a
 * spend; when there is none, the category takes its place rather than leaving a blank.
 */
export function ExpenseRow({ expense, showDate = true }: { expense: Transaction; showDate?: boolean }) {
  if (expense.loan) return <LoanLine expense={expense} showDate={showDate} />;
  if (expense.kind === 'INCOME') return <IncomeLine expense={expense} showDate={showDate} />;

  const title = expense.merchant ?? expense.category?.name ?? 'Tanpa kategori';

  return (
    <li>
      <Link
        to={`/expenses/${expense.id}`}
        data-tap
        className="-mx-2 flex items-center gap-3 rounded-2xl px-2 py-3 transition-colors duration-[var(--t-fast)] ease-out active:bg-surface-2"
      >
        <CategoryIcon icon={expense.category?.icon} color={expense.category?.color} />

        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-semibold text-ink">{title}</span>
          <span className="mt-0.5 flex items-center gap-1.5 text-xs text-ink-3">
            {/* Joined rather than interleaved, so a hidden date never leaves a leading "·". */}
            <span className="truncate">
              {[
                showDate ? formatDayShort(expense.occurredOn) : null,
                expense.merchant && expense.category ? expense.category.name : null,
                PAYMENT_METHOD_LABELS[expense.paymentMethod],
              ]
                .filter(Boolean)
                .join(' · ')}
            </span>
            {expense.receipts.length > 0 ? (
              <ImageIcon className="h-3 w-3 shrink-0" aria-label={`${expense.receipts.length} struk`} />
            ) : null}
          </span>
        </span>

        <span className="tabular shrink-0 text-[15px] font-bold text-ink">
          {formatRupiah(expense.amount)}
        </span>
      </Link>
    </li>
  );
}

/**
 * Money lent out, or coming back. It opens the loan rather than the expense detail: the
 * loan is where it can be changed, and where it makes sense.
 */
function LoanLine({ expense, showDate }: { expense: Transaction; showDate: boolean }) {
  const loan = expense.loan!;
  const incoming = expense.kind === 'LOAN_IN';

  return (
    <li>
      <Link
        to={`/loans/${loan.id}`}
        data-tap
        className="-mx-2 flex items-center gap-3 rounded-2xl px-2 py-3 transition-colors duration-[var(--t-fast)] ease-out active:bg-surface-2"
      >
        <CategoryIcon icon={null} color="var(--warn)" fallback={HandCoins} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-semibold text-ink">
            {incoming ? `Dibalikin ${loan.borrowerName}` : `Dipinjemin ke ${loan.borrowerName}`}
          </span>
          <span className="mt-0.5 flex items-center gap-1.5 text-xs text-ink-3">
            {showDate ? <span>{formatDayShort(expense.occurredOn)}</span> : null}
            {showDate ? <span aria-hidden>·</span> : null}
            <span>Pinjaman</span>
          </span>
        </span>
        <span
          className={cn(
            'tabular shrink-0 text-[15px] font-bold',
            incoming ? 'text-pos' : 'text-ink',
          )}
        >
          {incoming ? '+' : ''}
          {formatRupiah(expense.amount)}
        </span>
      </Link>
    </li>
  );
}

/**
 * Money that came into the wallet from outside. It has no category or payment method, so
 * the row says what it is instead, and the amount is green with a plus sign so it never
 * reads as spending at a glance.
 */
function IncomeLine({ expense, showDate }: { expense: Transaction; showDate: boolean }) {
  return (
    <li>
      <Link
        to={`/expenses/${expense.id}`}
        data-tap
        className="-mx-2 flex items-center gap-3 rounded-2xl px-2 py-3 transition-colors duration-[var(--t-fast)] ease-out active:bg-surface-2"
      >
        <CategoryIcon icon={null} color="var(--pos)" fallback={ArrowDownLeft} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-semibold text-ink">
            {expense.merchant ?? 'Pemasukan'}
          </span>
          <span className="mt-0.5 flex items-center gap-1.5 text-xs text-ink-3">
            {showDate ? <span>{formatDayShort(expense.occurredOn)}</span> : null}
            {showDate ? <span aria-hidden>·</span> : null}
            <span>Pemasukan</span>
          </span>
        </span>
        <span className="tabular shrink-0 text-[15px] font-bold text-pos">
          +{formatRupiah(expense.amount)}
        </span>
      </Link>
    </li>
  );
}
