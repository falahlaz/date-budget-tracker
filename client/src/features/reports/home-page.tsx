import { Frown, Meh, PartyPopper, Repeat, Smile, Target, Wallet } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { PageHeader } from '@/components/app-shell';
import { Button } from '@/components/ui/button';
import { ButterCard, Card } from '@/components/ui/card';
import { EmptyState, ErrorState, LoadingBlock, Meter, Skeleton } from '@/components/ui/feedback';
import { HideAmountsToggle, Money, TONE_FILL, toneFor, type MoneyTone } from '@/components/ui/money';
import { useAuth } from '@/features/auth/auth-context';
import { BillsHomeCard } from '@/features/bills/bills-home-card';
import { LoansHomeCard } from '@/features/loans/loans-home-card';
import { NotificationsHomeCard } from '@/features/notifications/notifications-home-card';
import { SectionHead, SectionLink } from '@/components/ui/section';
import { useExpenses } from '@/features/expenses/hooks';
import { ExpenseRow } from '@/features/expenses/expense-row';
import { cn } from '@/lib/cn';
import { useHideAmounts } from '@/lib/privacy';
import { formatDateLong, formatPeriodLong, formatRupiah, formatWeekdayShort } from '@/lib/format';
import type { DayRow, TodayReport, WeekReport } from '@/types/api';
import { useCurrentWeekReport, useTodayReport } from './hooks';

/**
 * S2 Home / Today (PRD 9.3).
 *
 * The screen answers one question first -- "how much can I spend right now" -- and then
 * immediately shows what today's restraint buys at the weekend. That second card is the
 * whole product thesis made visible.
 */
export function HomePage() {
  const today = useTodayReport();
  const week = useCurrentWeekReport();
  const { user } = useAuth();

  if (today.isLoading || week.isLoading) return <LoadingBlock />;
  if (today.error)
    return <ErrorState message={(today.error as Error).message} onRetry={() => today.refetch()} />;
  if (!today.data || !week.data) return null;

  const period = today.data.date.slice(0, 7);
  const hasBudget = week.data.weekBudget > 0 || today.data.dayBudget > 0;

  return (
    <>
      <PageHeader
        eyebrow={formatDateLong(today.data.date)}
        title={greeting(user?.displayName)}
      />

      {/* Without a budget every figure below would read Rp 0, which looks broken rather
          than new. Until there is one, the set-up card *is* the screen's headline. */}
      {hasBudget ? (
        <>
          <Hero today={today.data} week={week.data} />
          <WeekendProjection today={today.data} week={week.data} />
          <WeekStrip days={week.data.days} weekIndex={week.data.weekIndex} />
        </>
      ) : (
        <NoBudgetNotice period={period} />
      )}
      <NotificationsHomeCard />
      <BillsHomeCard />
      <LoansHomeCard />
      <RecentExpenses />
    </>
  );
}

/** "Halo, Falah" -- the first name only, so a long display name never wraps the title. */
function greeting(displayName: string | undefined): string {
  const first = displayName?.trim().split(/\s+/)[0];
  return first ? `Halo, ${first} 👋` : 'Halo 👋';
}

function NoBudgetNotice({ period }: { period: string }) {
  return (
    <Card className="mb-6 flex gap-4 border-accent-line bg-accent-soft">
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-accent text-accent-on">
        <Target className="h-5 w-5" aria-hidden />
      </span>
      <div className="min-w-0">
        <p className="text-[15px] font-bold text-ink">
          Yuk, set budget {formatPeriodLong(period)}
        </p>
        <p className="mt-1 text-[13px] text-ink-2">
          Cukup satu angka per bulan. Nanti dibagi jadi jatah harian, dan sisanya jadi
          budget weekend-mu.
        </p>
        <Button asChild className="mt-4" size="md">
          <Link to="/budget">Set budget sekarang</Link>
        </Button>
      </div>
    </Card>
  );
}

/**
 * The number of the screen, on the one coloured surface the screen has.
 *
 * Weekdays show today's allowance; weekends show what is left of the weekend budget. The
 * status pill carries the safe / tight / over reading in words, so the state never rests
 * on colour alone (PRD 9.1, 11) -- the card itself stays violet whatever happens.
 */
function Hero({ today, week }: { today: TodayReport; week: WeekReport }) {
  const isWeekend = today.dayType === 'WEEKEND';
  const value = isWeekend ? week.weekendBudget - week.weekendSpent : today.remaining;
  const total = isWeekend ? week.weekendBudget : today.dayBudget;
  const spent = isWeekend ? week.weekendSpent : today.spent;
  const tone = toneFor(value, total);
  const ratio = total > 0 ? Math.min(Math.max(spent / total, 0), 1) : 0;

  return (
    <section className="hero-surface relative mb-6 overflow-hidden rounded-[28px] p-6 shadow-[0_24px_48px_-24px_var(--hero-to)]">
      {/* Two soft discs: depth without an image, and they stay out of the text's way. */}
      <span aria-hidden className="pointer-events-none absolute -top-16 -right-10 h-48 w-48 rounded-full bg-white/10" />
      <span aria-hidden className="pointer-events-none absolute -bottom-20 -left-12 h-40 w-40 rounded-full bg-white/5" />

      <div className="relative">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <span className="text-[13px] font-semibold text-white/80">
              {isWeekend ? `Sisa jatah weekend W${week.weekIndex}` : 'Sisa jatah hari ini'}
            </span>
            <HideAmountsToggle className="text-white/70 hover:bg-white/15 hover:text-white" />
          </div>
          <TonePill tone={tone} />
        </div>

        <div className="amount-hero text-[42px] text-white sm:text-5xl">{formatRupiah(value)}</div>

        <div className="mt-5 h-2 w-full overflow-hidden rounded-full bg-white/20">
          <div
            className={cn(
              'h-full rounded-full transition-[width] duration-700 ease-out',
              tone === 'over' ? 'bg-[#ffb4bc]' : tone === 'warn' ? 'bg-[#ffd28a]' : 'bg-white',
            )}
            style={{ width: `${ratio * 100}%` }}
          />
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3">
          <HeroStat label={isWeekend ? 'Jatah weekend' : 'Jatah harian'} value={total} />
          <HeroStat label="Terpakai" value={spent} />
        </div>
      </div>
    </section>
  );
}

function HeroStat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-2xl bg-white/12 px-3.5 py-2.5">
      <div className="text-xs font-medium text-white/70">{label}</div>
      <div className="tabular mt-0.5 text-[15px] font-bold text-white">{formatRupiah(value)}</div>
    </div>
  );
}

const TONE_PILL: Record<MoneyTone, { label: string; icon: typeof Smile }> = {
  safe: { label: 'Aman', icon: Smile },
  warn: { label: 'Mepet', icon: Meh },
  over: { label: 'Over', icon: Frown },
  neutral: { label: 'Belum ada budget', icon: Meh },
};

function TonePill({ tone }: { tone: MoneyTone }) {
  const { label, icon: Icon } = TONE_PILL[tone];

  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-1 text-xs font-bold text-white">
      <Icon className="h-3.5 w-3.5" aria-hidden />
      {label}
    </span>
  );
}

/**
 * The discipline card (PRD 9.3, item 3).
 *
 * Butter, because a weekend is the only thing butter ever marks. Phrased as a consequence
 * rather than a statistic: "spend nothing more today and the weekend has X" is what
 * actually changes behaviour.
 */
function WeekendProjection({ today, week }: { today: TodayReport; week: WeekReport }) {
  if (today.dayType === 'WEEKEND') {
    return (
      <Card className="mb-7 flex items-center gap-4">
        <IconBadge className="bg-accent-soft text-accent-ink">
          <Repeat className="h-5 w-5" />
        </IconBadge>
        <div className="min-w-0">
          <p className="text-[13px] leading-snug text-ink-2">
            Sisa minggu ini jadi jatah tambahan minggu depan
          </p>
          <Money amount={week.weekRemaining} className="amount-display mt-0.5 text-2xl" />
        </div>
      </Card>
    );
  }

  return (
    <ButterCard className="mb-7 flex items-center gap-4">
      <IconBadge className="bg-butter text-[#4a3000]">
        <PartyPopper className="h-5 w-5" />
      </IconBadge>
      <div className="min-w-0">
        <div className="text-xs font-bold text-butter-ink">Proyeksi weekend</div>
        <p className="mt-0.5 text-[13px] leading-snug text-ink-2">
          Kalau ga jajan lagi hari ini, weekend nanti dapet
        </p>
        <p className="amount-display mt-1 text-2xl text-ink">
          {formatRupiah(week.projection.weekendBudgetIfNoMoreWeekdaySpend)}
        </p>
        <p className="mt-1 text-xs text-ink-3">
          Masih ada {week.projection.remainingWeekdayDays} hari kerja minggu ini.
        </p>
      </div>
    </ButterCard>
  );
}

/** The seven-day strip (PRD 9.3, item 4). */
function WeekStrip({ days, weekIndex }: { days: DayRow[]; weekIndex: number }) {
  const navigate = useNavigate();

  return (
    <section className="mb-7">
      <SectionHead
        title={`Minggu ini · W${weekIndex}`}
        action={<SectionLink onClick={() => navigate('/week')}>Lihat rincian</SectionLink>}
      />

      {/* Figures are thousands of rupiah -- seven cells have no room for a full amount,
          and the exact figure is one tap away on /week. */}
      <ul className="grid grid-cols-7 gap-1 rounded-lg border border-line/70 bg-surface p-2 shadow-sm">
        {days.map((day) => (
          <li key={day.date}>
            <DayCell day={day} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * One day of the strip.
 *
 * Weekend days take the butter surface; the bar inside carries the safe/warn/over tone.
 * The two never collide because butter is only ever the card and warn is only ever the
 * fill -- one is the ground, the other is the reading.
 */
function DayCell({ day }: { day: DayRow }) {
  const isWeekend = day.dayType === 'WEEKEND';
  const tone = toneFor(day.remaining, day.dayBudget);
  const spentNothing = day.spent === 0;
  const { hidden } = useHideAmounts();

  return (
    <div
      className={cn(
        'flex flex-col items-center gap-1.5 rounded-2xl px-0.5 py-2.5',
        'transition-[background-color] duration-[var(--t-base)] ease-out',
        isWeekend ? 'bg-butter-soft' : 'bg-transparent',
        day.isToday && 'bg-accent-soft ring-2 ring-accent',
      )}
      title={`${day.date}: ${formatRupiah(day.spent)} terpakai`}
    >
      <span className={cn('text-[11px] font-semibold', day.isToday ? 'text-accent-ink' : 'text-ink-3')}>
        {formatWeekdayShort(day.date)}
      </span>
      <span
        className={cn(
          'tabular text-[13px] font-semibold',
          spentNothing ? 'text-ink-3' : day.isToday ? 'text-ink' : 'text-ink-2',
        )}
      >
        {hidden
          ? '•••'
          : spentNothing
            ? '—'
            : day.spent < 1000
              ? '<1'
              : Math.round(day.spent / 1000)}
      </span>
      <Meter
        value={day.spent}
        max={day.dayBudget}
        size="sm"
        fillClassName={isWeekend && day.remaining >= 0 ? 'bg-butter' : TONE_FILL[tone]}
      />
      {day.remaining < 0 ? (
        <span className="text-[10px] font-bold text-neg">Over</span>
      ) : null}
    </div>
  );
}

function IconBadge({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <span aria-hidden className={cn('grid h-12 w-12 shrink-0 place-items-center rounded-2xl', className)}>
      {children}
    </span>
  );
}

function RecentExpenses() {
  const navigate = useNavigate();
  const { data, isLoading } = useExpenses({ limit: 5 });

  return (
    <section>
      <SectionHead
        title="Terakhir dicatat"
        action={<SectionLink onClick={() => navigate('/expenses')}>Semua</SectionLink>}
      />

      {isLoading ? (
        <div className="flex flex-col gap-2">
          {[0, 1, 2].map((index) => (
            <Skeleton key={index} className="h-12 w-full" />
          ))}
        </div>
      ) : data && data.items.length > 0 ? (
        <ul className="divide-y divide-line rounded-lg border border-line/70 bg-surface px-4 shadow-sm">
          {data.items.map((expense) => (
            <ExpenseRow key={expense.id} expense={expense} />
          ))}
        </ul>
      ) : (
        <EmptyState
          icon={<Wallet className="h-8 w-8" />}
          title="Belum ada pengeluaran"
          description="Tap tombol + di bawah buat catat pengeluaran pertamamu."
        />
      )}
    </section>
  );
}
