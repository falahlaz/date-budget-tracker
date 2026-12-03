import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react';
import { cn } from '@/lib/cn';

export interface ChipProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  selected?: boolean;
  /** Dot colour, used for category chips. */
  accent?: string;
  /** A dashed outline for "add something new" affordances. */
  ghost?: boolean;
  /** Forwarded to the button, so a caller can scroll one chip of a long row into view. */
  ref?: Ref<HTMLButtonElement>;
}

/** A single-tap control: the fastest possible input for a small, known set of options. */
export function Chip({ selected, accent, ghost, className, children, ...props }: ChipProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={cn(
        'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-4 text-sm font-medium',
        'transition-[background-color,border-color,color,transform] duration-[var(--t-fast)] ease-out active:scale-[0.96]',
        selected
          ? 'border-accent bg-accent text-accent-on shadow-[0_6px_16px_-8px_var(--accent)]'
          : 'border-line bg-surface text-ink-2 hover:border-line-strong hover:text-ink',
        ghost && !selected && 'border-dashed bg-transparent',
        className,
      )}
      {...props}
    >
      {accent ? (
        <span
          aria-hidden
          className="h-2 w-2 shrink-0 rounded-full ring-2 ring-white/60"
          style={{ backgroundColor: accent }}
        />
      ) : null}
      {children}
    </button>
  );
}

export function ChipRow({ children }: { children: ReactNode }) {
  return (
    <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {children}
    </div>
  );
}

/** Chips that wrap instead of scrolling: used inside the sheet, where there is no gutter. */
export function ChipWrap({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}
