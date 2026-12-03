import {
  ArrowDownToLine,
  ArrowUpFromLine,
  CalendarClock,
  CalendarDays,
  HandCoins,
  Home,
  Moon,
  PieChart,
  Plus,
  Receipt,
  Settings,
  Sun,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/features/auth/auth-context';
import { useActiveWalletType } from '@/features/wallets/wallet-context';
import { WalletSwitcher } from '@/features/wallets/wallet-switcher';
import { cn } from '@/lib/cn';
import { useTheme } from '@/lib/theme';
import type { WalletType } from '@/types/api';

type NavItem = { to: string; label: string; icon: typeof Home; end: boolean };

/**
 * The tab bar is a function of the active wallet's type (PRD v2 11.1).
 *
 * Switching wallet replaces the whole bar, because the two types are not two views of one
 * thing: one is about a weekly allowance, the other about a target. A savings wallet has
 * no week, so it has no Minggu tab.
 *
 * Tabs are split in two halves around the centre action, so the most-used button sits
 * exactly under the thumb whichever hand holds the phone.
 */
const TABS: Record<WalletType, { left: NavItem[]; right: NavItem[] }> = {
  DATE_BUDGET: {
    left: [
      { to: '/', label: 'Beranda', icon: Home, end: true },
      { to: '/week', label: 'Minggu', icon: CalendarDays, end: false },
    ],
    right: [
      { to: '/month', label: 'Bulan', icon: PieChart, end: false },
      { to: '/expenses', label: 'Riwayat', icon: Receipt, end: false },
    ],
  },
  SAVINGS: {
    left: [
      { to: '/', label: 'Beranda', icon: Home, end: true },
      { to: '/expenses', label: 'Riwayat', icon: Receipt, end: false },
    ],
    right: [{ to: '/month', label: 'Bulan', icon: PieChart, end: false }],
  },
};

/** Things that belong to the user rather than to a wallet: always one tap away on desktop. */
const MORE: NavItem[] = [
  { to: '/bills', label: 'Tagihan', icon: CalendarClock, end: false },
  { to: '/loans', label: 'Piutang', icon: HandCoins, end: false },
  { to: '/settings', label: 'Pengaturan', icon: Settings, end: false },
];

/**
 * The app frame (PRD 9.2).
 *
 * On a phone: a floating bottom bar with the add button in the middle, because the bottom
 * of the screen is the only region a thumb reaches without re-gripping, and adding an
 * expense has to take seconds (goal G3). The bar floats off the edge with its own
 * rounded body so it reads as a control rather than a strip glued to the screen.
 *
 * On a wide screen: a sidebar. A bottom bar stretched across a laptop is a phone layout
 * that forgot to resize.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const location = useLocation();
  const walletType = useActiveWalletType();

  // Every one of these opens over the screen underneath rather than replacing it, so the
  // numbers the user is acting on stay visible behind the sheet.
  const openSheet = (path: string) => navigate(path, { state: { background: location } });
  const savings = walletType === 'SAVINGS';
  const tabs = TABS[walletType];

  const primary = savings
    ? { label: 'Setor', onClick: () => openSheet('/savings/deposit'), icon: ArrowDownToLine }
    : { label: 'Catat', onClick: () => openSheet('/expenses/new'), icon: Plus };

  return (
    <div className="min-h-dvh bg-bg lg:grid lg:grid-cols-[260px_1fr]">
      <Sidebar
        items={[...tabs.left, ...tabs.right]}
        primary={primary}
        onWithdraw={savings ? () => openSheet('/savings/withdraw') : undefined}
      />

      <div className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col">
        <main className="animate-rise flex-1 px-4 pt-5 pb-32 sm:px-6 lg:pt-10 lg:pb-16">
          {children}
        </main>
      </div>

      <nav
        aria-label="Navigasi utama"
        className="fixed inset-x-0 bottom-0 z-30 px-3 pb-[max(12px,env(safe-area-inset-bottom))] lg:hidden"
      >
        <ul
          className="mx-auto flex max-w-md items-center gap-0.5 rounded-[28px] border border-line/70 px-2 py-1.5 shadow-lg backdrop-blur-xl"
          style={{ backgroundColor: 'color-mix(in srgb, var(--surface) 88%, transparent)' }}
        >
          {tabs.left.map((tab) => (
            <TabItem key={tab.to} {...tab} />
          ))}

          <li className="flex shrink-0 justify-center px-1">
            <button
              type="button"
              onClick={primary.onClick}
              aria-label={savings ? 'Setor ke tabungan' : 'Catat pengeluaran atau pemasukan'}
              className={cn(
                'grid h-14 w-14 place-items-center rounded-full text-white',
                'bg-[linear-gradient(135deg,var(--hero-from),var(--hero-to))]',
                'shadow-[0_10px_24px_-8px_var(--accent)] ring-4 ring-bg',
                'transition-transform duration-[var(--t-fast)] ease-[var(--ease-spring)] hover:-translate-y-0.5 active:scale-[0.92]',
                savings && 'bg-[linear-gradient(135deg,#22c08f,#0f8a66)] shadow-[0_10px_24px_-8px_var(--pos)]',
              )}
            >
              <primary.icon className="h-6 w-6" strokeWidth={2.5} />
            </button>
          </li>

          {tabs.right.map((tab) => (
            <TabItem key={tab.to} {...tab} />
          ))}

          {savings ? (
            // Tarik stays one tap away: burying it behind a chooser would make the honest
            // action -- recording a withdrawal -- the slower one.
            <li className="min-w-0 flex-1">
              <button
                type="button"
                onClick={() => openSheet('/savings/withdraw')}
                className="flex h-12 w-full flex-col items-center justify-center gap-0.5 rounded-2xl text-[11px] font-semibold text-ink-3 transition-colors active:scale-95"
              >
                <ArrowUpFromLine className="h-5 w-5" aria-hidden />
                Tarik
              </button>
            </li>
          ) : null}
        </ul>
      </nav>
    </div>
  );
}

function Sidebar({
  items,
  primary,
  onWithdraw,
}: {
  items: NavItem[];
  primary: { label: string; onClick: () => void; icon: typeof Home };
  onWithdraw?: () => void;
}) {
  const { user } = useAuth();

  return (
    <aside className="sticky top-0 hidden h-dvh flex-col gap-6 border-r border-line bg-surface px-4 py-6 lg:flex">
      <Link to="/" className="flex items-center gap-2.5 px-2">
        <BrandMark />
        <span className="text-[17px] font-extrabold tracking-tight text-ink">Tanggal Tua</span>
      </Link>

      <div className="flex flex-col gap-2 px-1">
        <button
          type="button"
          onClick={primary.onClick}
          className="hero-surface flex h-12 items-center justify-center gap-2 rounded-full text-sm font-bold shadow-[0_10px_24px_-10px_var(--accent)] transition-transform active:scale-[0.98]"
        >
          <primary.icon className="h-5 w-5" /> {primary.label === 'Catat' ? 'Catat transaksi' : 'Setor'}
        </button>
        {onWithdraw ? (
          <button
            type="button"
            onClick={onWithdraw}
            className="flex h-11 items-center justify-center gap-2 rounded-full border border-line text-sm font-semibold text-ink-2 hover:bg-surface-2"
          >
            <ArrowUpFromLine className="h-4 w-4" /> Tarik
          </button>
        ) : null}
      </div>

      <nav aria-label="Navigasi samping" className="flex flex-1 flex-col gap-0.5">
        {items.map((item) => (
          <SideLink key={item.to} {...item} />
        ))}
        <div className="mt-4 mb-1 px-3 text-xs font-semibold text-ink-3">Lainnya</div>
        {MORE.map((item) => (
          <SideLink key={item.to} {...item} />
        ))}
      </nav>

      {user ? (
        <div className="flex items-center gap-3 rounded-2xl bg-surface-2 p-3">
          <Avatar name={user.displayName} />
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold text-ink">{user.displayName}</div>
            <div className="truncate text-xs text-ink-3">{user.email}</div>
          </div>
        </div>
      ) : null}
    </aside>
  );
}

function SideLink({ to, label, icon: Icon, end }: NavItem) {
  return (
    <NavLink
      to={to}
      end={end}
      data-tap
      className={({ isActive }) =>
        cn(
          'flex items-center gap-3 rounded-xl px-3 text-sm font-semibold transition-colors',
          isActive ? 'bg-accent-soft text-accent-ink' : 'text-ink-2 hover:bg-surface-2 hover:text-ink',
        )
      }
    >
      <Icon className="h-5 w-5" aria-hidden />
      {label}
    </NavLink>
  );
}

/**
 * The Tanggal Tua mark: a calendar page curling up at the corner into a wink and a smile,
 * the coin as its eye. Drawn on its own white tile so it reads on any ground, the violet
 * login panel included. Same artwork as public/icon.svg.
 */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 1024 1024"
      aria-hidden
      className={cn('h-9 w-9 shrink-0 drop-shadow-[0_4px_10px_rgba(70,54,214,0.25)]', className)}
    >
      <rect width="1024" height="1024" rx="232" fill="#FFFFFF" />
      <g transform="translate(-20 1)">
        <path d="M232 288L270 258H708V560L734 766L682 804H232Z" fill="#5B50E8" />
        <path d="M300 288H680V374L300 402Z" fill="#F4B43F" />
        <path d="M302 566C326 690 450 758 590 766H318Z" fill="#F4B43F" />
        <path d="M600 694L832 686L722 704Z" fill="#5B50E8" />
        <path
          d="M300 402L680 374C700 480 740 620 832 686L490 694C360 690 310 560 300 402Z"
          fill="#FFFFFF"
        />
        <path
          d="M680 374C700 480 740 620 832 686L490 694C360 690 310 560 300 402"
          fill="none"
          stroke="#5B50E8"
          strokeWidth="28"
          strokeLinejoin="round"
        />
        <rect x="362" y="218" width="46" height="106" rx="23" fill="#5B50E8" />
        <rect x="570" y="218" width="46" height="106" rx="23" fill="#5B50E8" />
        <circle cx="588" cy="470" r="40" fill="#5B50E8" />
        <circle cx="596" cy="462" r="38" fill="#F4B43F" />
        <path
          d="M592 434a30 30 0 0 1 28 46"
          fill="none"
          stroke="#5B50E8"
          strokeWidth="9"
          strokeLinecap="round"
        />
        <path
          d="M452 578C494 632 594 640 634 550"
          fill="none"
          stroke="#5B50E8"
          strokeWidth="28"
          strokeLinecap="round"
        />
      </g>
    </svg>
  );
}

/** Initials on a soft accent disc. */
export function Avatar({ name, className }: { name: string; className?: string }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');

  return (
    <span
      aria-hidden
      className={cn(
        'grid h-10 w-10 shrink-0 place-items-center rounded-full bg-accent-soft text-sm font-bold text-accent-ink',
        className,
      )}
    >
      {initials || '?'}
    </span>
  );
}

function TabItem({ to, label, icon: Icon, end }: NavItem) {
  return (
    <li className="min-w-0 flex-1">
      <NavLink
        to={to}
        end={end}
        data-tap
        className={({ isActive }) =>
          cn(
            'group flex h-12 flex-col items-center justify-center gap-0.5 rounded-2xl text-[11px] font-semibold',
            'transition-colors duration-[var(--t-fast)] ease-out active:scale-95',
            isActive ? 'text-accent-ink' : 'text-ink-3 hover:text-ink-2',
          )
        }
      >
        {({ isActive }) => (
          <>
            <span
              className={cn(
                'grid h-7 w-12 place-items-center rounded-full transition-colors duration-[var(--t-base)]',
                isActive && 'bg-accent-soft',
              )}
            >
              <Icon className="h-[19px] w-[19px]" strokeWidth={isActive ? 2.4 : 2} aria-hidden />
            </span>
            {label}
          </>
        )}
      </NavLink>
    </li>
  );
}

/**
 * The screen header: a mono eyebrow over a Fraunces title.
 *
 * The eyebrow is where the date or period lives, so the title can stay a name rather than
 * growing into a sentence.
 */
export function PageHeader({
  title,
  subtitle,
  eyebrow,
  action,
  chrome = true,
}: {
  title: string;
  subtitle?: string;
  eyebrow?: string;
  action?: ReactNode;
  /** Off on Settings itself, where both controls point at the screen you are on. */
  chrome?: boolean;
}) {
  return (
    <header className="mb-6">
      {/* The switcher gets a row of its own: squeezed beside the title it truncated every
          wallet name to two letters on a phone, and which wallet you are looking at
          changes what the whole screen means. */}
      {chrome ? (
        <div className="mb-5 flex items-center justify-between gap-2">
          <WalletSwitcher />
          <div className="flex shrink-0 items-center gap-1">
            <HeaderChrome />
          </div>
        </div>
      ) : null}
      <div className="flex items-end justify-between gap-4">
        <div className="min-w-0">
          {eyebrow ? <div className="mb-1 text-[13px] font-medium text-ink-3">{eyebrow}</div> : null}
          <h1 className="title-display text-[28px] text-ink">{title}</h1>
          {subtitle ? <p className="mt-1 text-sm text-ink-2">{subtitle}</p> : null}
        </div>
        {action ? <div className="flex shrink-0 items-center gap-1">{action}</div> : null}
      </div>
    </header>
  );
}

/**
 * The two controls every screen carries: flip the theme, or open Settings.
 *
 * Settings had a route and no way in -- the only way to reach it was to type the URL --
 * so everything behind it, the theme control included, may as well not have existed.
 */
export function HeaderChrome() {
  const { resolved, setTheme } = useTheme();
  const next = resolved === 'dark' ? 'light' : 'dark';

  return (
    <>
      <button
        type="button"
        // Flips against what is on screen rather than against the stored preference, so a
        // tap while on "Sistem" pins a real choice instead of appearing to do nothing.
        onClick={() => setTheme(next)}
        aria-label={next === 'dark' ? 'Ganti ke mode gelap' : 'Ganti ke mode terang'}
        className={ICON_BUTTON}
      >
        {resolved === 'dark' ? (
          <Sun className="h-5 w-5" aria-hidden />
        ) : (
          <Moon className="h-5 w-5" aria-hidden />
        )}
      </button>

      <Link to="/settings" aria-label="Pengaturan" data-tap className={cn(ICON_BUTTON, 'lg:hidden')}>
        <Settings className="h-5 w-5" aria-hidden />
      </Link>
    </>
  );
}

const ICON_BUTTON =
  'grid h-11 w-11 shrink-0 place-items-center rounded-full border border-line/70 bg-surface text-ink-2 shadow-sm transition-colors duration-[var(--t-fast)] ease-out hover:text-ink active:scale-95';
