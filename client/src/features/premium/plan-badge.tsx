import { Crown } from 'lucide-react';
import { cn } from '@/lib/cn';
import type { AuthUser } from '@/types/api';
import { formatPremiumUntil } from './premium-copy';

/** `Gratis` or `Premium · s.d. 31 Desember 2026`, for the profile card. */
export function PlanBadge({ user, className }: { user: AuthUser; className?: string }) {
  const premium = user.plan === 'PREMIUM';

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold',
        premium ? 'bg-butter-soft text-butter-ink' : 'bg-surface-2 text-ink-2',
        className,
      )}
    >
      {premium ? <Crown aria-hidden className="h-3.5 w-3.5" /> : null}
      {premium
        ? `Premium${user.premiumUntil ? ` · ${premiumUntilLabel(user.premiumUntil)}` : ''}`
        : 'Gratis'}
    </span>
  );
}

export function premiumUntilLabel(premiumUntil: string): string {
  const formatted = formatPremiumUntil(premiumUntil);
  return formatted === 'Seumur hidup' ? formatted : `s.d. ${formatted}`;
}
