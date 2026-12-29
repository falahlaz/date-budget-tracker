import { BellRing } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useNotifications } from './hooks';

/** One line on Home, and only while something is waiting. Otherwise it is not there. */
export function NotificationsHomeCard() {
  const { data } = useNotifications('review');
  if (!data || data.length === 0) return null;

  return (
    <Link
      to="/notifications"
      className="mb-7 flex w-full items-center gap-3 rounded-lg border border-accent-line bg-accent-soft px-4 py-3.5 text-[13px] text-ink"
    >
      <BellRing className="h-5 w-5 shrink-0 text-accent-ink" aria-hidden />
      <span className="flex-1">
        <b className="font-semibold">{data.length} pembayaran</b> dari notif perlu dicek
      </span>
      <span className="font-medium text-accent-ink">Cek</span>
    </Link>
  );
}
