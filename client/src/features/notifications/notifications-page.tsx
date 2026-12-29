import { BellRing } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { PageHeader } from '@/components/app-shell';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState, ErrorState, LoadingBlock } from '@/components/ui/feedback';
import { Segmented } from '@/components/ui/section';
import { ApiError } from '@/lib/api';
import { formatDayShort, formatRupiah } from '@/lib/format';
import { useHideAmounts } from '@/lib/privacy';
import type { PaymentNotification } from '@/types/api';
import { ConfirmSheet } from './confirm-sheet';
import {
  useDismissNotification,
  useNotifications,
  useSplitNotification,
  type NotificationView,
} from './hooks';
import { SOURCE_LABELS, sourcesLine, statusLine } from './notification-labels';

const VIEWS: ReadonlyArray<{ value: NotificationView; label: string }> = [
  { value: 'review', label: 'Perlu dicek' },
  { value: 'history', label: 'Riwayat' },
];

const clock = new Intl.DateTimeFormat('id-ID', {
  timeZone: 'Asia/Jakarta',
  hour: '2-digit',
  minute: '2-digit',
});

/** Payments the phone sent in: the ones waiting for a decision, and what became of the rest. */
export function NotificationsPage() {
  const [view, setView] = useState<NotificationView>('review');
  const [confirming, setConfirming] = useState<PaymentNotification | null>(null);
  const { data, isLoading, error, refetch } = useNotifications(view);

  return (
    <>
      <PageHeader eyebrow="Dari notifikasi" title="Pembayaran" />
      <div className="mb-5">
        <Segmented label="Tampilan" value={view} onChange={setView} options={VIEWS} />
      </div>

      {isLoading ? <LoadingBlock /> : null}
      {error ? <ErrorState message={error.message} onRetry={() => void refetch()} /> : null}
      {data?.length === 0 ? (
        <EmptyState
          icon={<BellRing className="h-8 w-8" />}
          title={view === 'review' ? 'Nggak ada yang perlu dicek' : 'Belum ada riwayat'}
          description="HP yang ngirim notif diatur di Pengaturan, bagian Catat otomatis."
          action={
            <Button asChild variant="secondary">
              <Link to="/settings">Buka Pengaturan</Link>
            </Button>
          }
        />
      ) : null}

      <ul className="flex flex-col gap-3">
        {(data ?? []).map((item) => (
          <li key={item.id}>
            <NotificationCard item={item} onConfirm={() => setConfirming(item)} />
          </li>
        ))}
      </ul>

      {confirming ? (
        <ConfirmSheet key={confirming.id} item={confirming} onClose={() => setConfirming(null)} />
      ) : null}
    </>
  );
}

function NotificationCard({
  item,
  onConfirm,
}: {
  item: PaymentNotification;
  onConfirm: () => void;
}) {
  const dismiss = useDismissNotification();
  const split = useSplitNotification();
  const { hidden } = useHideAmounts();
  // The original text spells the amount out, so hide-amounts mode has to reach it too.
  const mask = (text: string) => (hidden ? text.replace(/\d/g, '•') : text);

  const run = async (action: Promise<void>, done: string) => {
    try {
      await action;
      toast.success(done);
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Gagal, coba lagi');
    }
  };

  return (
    <Card className="px-4 py-3.5">
      <div className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 truncate text-sm font-medium text-ink">
          {item.merchant ?? 'Tanpa nama'}
        </span>
        <span className="tabular shrink-0 font-mono text-[13px] font-medium text-ink">
          {item.kind === 'INCOME' ? '+' : ''}
          {formatRupiah(item.amount)}
        </span>
      </div>
      <p className="mt-1 text-xs text-ink-3">
        {sourcesLine(item)} · {formatDayShort(item.occurredOn)},{' '}
        {clock.format(new Date(item.postedAt))}
      </p>
      <p className="mt-1 text-xs text-ink-2">{statusLine(item)}</p>

      <details className="mt-2 text-xs text-ink-2">
        <summary className="cursor-pointer py-1.5 text-ink-3">Teks asli</summary>
        <ul className="flex flex-col gap-2">
          {item.messages.map((message) => (
            <li key={message.id} className="rounded-sm bg-surface-2 p-2.5">
              <p className="label-micro mb-1">{SOURCE_LABELS[message.source]}</p>
              <p className="font-medium break-words">{mask(message.title)}</p>
              <p className="break-words whitespace-pre-line">{mask(message.body)}</p>
              {message.id !== item.id ? (
                <button
                  type="button"
                  className="mt-1 min-h-11 font-medium text-accent-ink"
                  disabled={split.isPending}
                  onClick={() => void run(split.mutateAsync(message.id), 'Dipisah')}
                >
                  Pisahkan, ini transaksi lain
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      </details>

      {item.status === 'NEEDS_REVIEW' ? (
        <div className="mt-2 flex gap-2">
          <Button className="flex-1" onClick={onConfirm}>
            Catat
          </Button>
          <Button
            className="flex-1"
            variant="secondary"
            disabled={dismiss.isPending}
            onClick={() => void run(dismiss.mutateAsync(item.id), 'Diabaikan')}
          >
            Abaikan
          </Button>
        </div>
      ) : null}
      {item.status === 'IGNORED' ? (
        <Button className="mt-2 w-full" variant="secondary" onClick={onConfirm}>
          Catat aja
        </Button>
      ) : null}
      {item.transactionId !== null ? (
        <Button asChild className="mt-2 w-full" variant="secondary">
          <Link to={`/expenses/${item.transactionId}`}>Lihat transaksi</Link>
        </Button>
      ) : null}
    </Card>
  );
}
