import { ReceiptText } from 'lucide-react';
import { Link } from 'react-router-dom';
import { CategoryIcon } from '@/components/ui/category-icon';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/cn';
import { formatRupiah } from '@/lib/format';
import type { Bill } from '@/types/api';
import { BILL_CATEGORY_LABELS, billStatusLine, installmentLine, type BillTone } from './bill-labels';

const TONE_TEXT: Record<BillTone, string> = {
  over: 'text-neg',
  warn: 'text-warn',
  ok: 'text-pos',
  idle: 'text-ink-3',
};

const TONE_COLOR: Record<BillTone, string> = {
  over: 'var(--neg)',
  warn: 'var(--warn)',
  ok: 'var(--pos)',
  idle: 'var(--text-3)',
};

/**
 * One bill in a list. The row opens the bill; the Bayar button, when there is one, pays
 * it without leaving the screen -- the whole point of seeing it on Home.
 */
export function BillRow({ bill, onPay }: { bill: Bill; onPay?: (bill: Bill) => void }) {
  const status = billStatusLine(bill);
  const installment = installmentLine(bill);
  // Settled for this month: paying ahead stays possible from the bill itself, but a list
  // full of Bayar buttons on things already paid would bury the ones that are not.
  const payable =
    onPay && !bill.isArchived && bill.schedule.status !== 'DONE' && bill.schedule.status !== 'PAID';

  return (
    <li className="flex items-center gap-3 py-3">
      <Link
        to={`/bills/${bill.id}`}
        data-tap
        className="-mx-2 flex min-w-0 flex-1 items-center gap-3 rounded-2xl px-2 transition-colors duration-[var(--t-fast)] ease-out active:bg-surface-2"
      >
        <CategoryIcon icon={null} color={TONE_COLOR[status.tone]} fallback={ReceiptText} />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline gap-2">
            <span className="truncate text-[15px] font-semibold text-ink">{bill.name}</span>
            <span className="tabular ml-auto shrink-0 text-[15px] font-bold text-ink">
              {formatRupiah(bill.amount)}
            </span>
          </span>
          <span className="mt-0.5 block truncate text-xs text-ink-3">
            {[bill.platform, BILL_CATEGORY_LABELS[bill.category], installment]
              .filter(Boolean)
              .join(' · ')}
          </span>
          <span className={cn('mt-0.5 block truncate text-xs font-medium', TONE_TEXT[status.tone])}>
            {status.text}
          </span>
        </span>
      </Link>

      {payable ? (
        <Button
          size="md"
          variant={bill.schedule.unpaidDueCount > 0 ? 'primary' : 'secondary'}
          className="h-9 min-h-0 shrink-0 px-4 text-[13px]"
          onClick={() => onPay(bill)}
        >
          Bayar
        </Button>
      ) : null}
    </li>
  );
}
