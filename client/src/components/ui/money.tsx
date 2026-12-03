import { Eye, EyeOff } from 'lucide-react';
import { cn } from '@/lib/cn';
import { formatCompactRupiah, formatRupiah } from '@/lib/format';
import { useHideAmounts } from '@/lib/privacy';

export type MoneyTone = 'safe' | 'warn' | 'over' | 'neutral';

/**
 * Picks the tone for a remaining/total pair.
 *
 * Amber at 80% is a warning, not a failure: it is the point where the rest of the week
 * starts to get tight but nothing has gone wrong yet.
 */
export function toneFor(remaining: number, total: number): MoneyTone {
  if (remaining < 0) return 'over';
  if (total <= 0) return 'neutral';
  return remaining / total <= 0.2 ? 'warn' : 'safe';
}

const TONE_TEXT: Record<MoneyTone, string> = {
  safe: 'text-pos',
  warn: 'text-warn',
  over: 'text-neg',
  neutral: 'text-ink',
};

/** The same four tones as a fill, for meters and day bars. */
export const TONE_FILL: Record<MoneyTone, string> = {
  safe: 'bg-pos',
  warn: 'bg-warn',
  over: 'bg-neg',
  neutral: 'bg-accent',
};

export interface MoneyProps {
  amount: number;
  tone?: MoneyTone;
  compact?: boolean;
  /** Show the OVER badge when negative. Off inside tables, where a column header carries it. */
  showOverBadge?: boolean;
  className?: string;
}

/**
 * Renders an amount with its tone.
 *
 * A negative amount always carries the literal word OVER alongside the colour: "over
 * budget" must never be communicated by colour alone (PRD 9.1, 11).
 */
export function Money({ amount, tone, compact, showOverBadge = true, className }: MoneyProps) {
  const resolved: MoneyTone = tone ?? (amount < 0 ? 'over' : 'neutral');
  const text = compact ? formatCompactRupiah(amount) : formatRupiah(amount);

  return (
    <span className={cn('tabular inline-flex items-center gap-1.5', TONE_TEXT[resolved], className)}>
      {text}
      {amount < 0 && showOverBadge ? <OverBadge /> : null}
    </span>
  );
}

/**
 * The big figure: Fraunces, tabular, sitting on the ground rather than inside a card.
 *
 * Serif on the money is the whole point of the type system -- it makes an amount read as
 * something personal rather than a line in a corporate report.
 */
export function MoneyHero({
  amount,
  tone,
  compact,
  className,
}: Omit<MoneyProps, 'showOverBadge'>) {
  const resolved: MoneyTone = tone ?? (amount < 0 ? 'over' : 'neutral');

  return (
    <div className={cn('flex items-baseline gap-3', className)}>
      <span className={cn('amount-hero text-[46px]', TONE_TEXT[resolved])}>
        {compact ? formatCompactRupiah(amount) : formatRupiah(amount)}
      </span>
      {amount < 0 ? <OverBadge /> : null}
    </div>
  );
}

export function OverBadge() {
  return (
    <span className="inline-flex shrink-0 items-center rounded-xs bg-neg-soft px-2 py-0.5 font-mono text-[9.5px] font-medium tracking-[0.1em] text-neg uppercase">
      Over
    </span>
  );
}

/** The receipt-card status pill: over / running / settled / not started yet. */
export function StatusBadge({
  tone,
  children,
}: {
  tone: 'over' | 'run' | 'ok' | 'idle';
  children: string;
}) {
  const styles = {
    over: 'bg-neg-soft text-neg',
    run: 'bg-accent-soft text-accent-ink',
    ok: 'bg-pos-soft text-pos',
    // A week that has not started has nothing to report, so it reads as chrome rather
    // than as one of the three outcomes.
    idle: 'bg-surface-3 text-ink-3',
  } as const;

  return (
    <span
      className={cn(
        'inline-flex items-center rounded-xs px-2 py-0.5 font-mono text-[9.5px] font-medium tracking-[0.1em] uppercase',
        styles[tone],
      )}
    >
      {children}
    </span>
  );
}

/**
 * The eye beside the balance: hides or shows every amount in the app (see privacy.ts).
 *
 * It sits next to the figure it hides rather than in the header, because that is where a
 * thumb already goes to check the balance -- and the header had no width left on a phone.
 */
export function HideAmountsToggle({ className }: { className?: string }) {
  const { hidden, toggle } = useHideAmounts();

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={hidden ? 'Tampilkan saldo' : 'Sembunyikan saldo'}
      aria-pressed={hidden}
      className={cn(
        // 36px square; -my-2 lets it overhang vertically so the tap target stays big
        // without pushing the label line taller.
        '-my-2 grid h-9 w-9 shrink-0 place-items-center rounded-sm text-ink-3',
        'transition-colors duration-[var(--t-fast)] ease-out hover:bg-surface-2 hover:text-ink-2 active:scale-95',
        className,
      )}
    >
      {hidden ? <EyeOff className="h-4 w-4" aria-hidden /> : <Eye className="h-4 w-4" aria-hidden />}
    </button>
  );
}
