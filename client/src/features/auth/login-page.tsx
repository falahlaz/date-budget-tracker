import { CalendarHeart, Eye, EyeOff, PartyPopper, PiggyBank } from 'lucide-react';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { BrandMark } from '@/components/app-shell';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { useAuthConfig } from '@/features/premium/hooks';
import { ApiError } from '@/lib/api';
import { useAuth } from './auth-context';

/**
 * Whether this server lets people sign up (ALLOW_REGISTRATION). `null` while asking, and
 * `false` when the question itself fails -- a missing link is better than a dead one.
 */
function useRegistrationEnabled(): boolean | null {
  const config = useAuthConfig();
  if (config.isError) return false;
  return config.data?.registrationEnabled ?? null;
}

/** Set by the reset page on success, so the login screen can say the new password is in. */
export interface LoginNotice {
  notice?: string;
}

const FLASH_KEY = 'tanggal-tua.login-notice';

/**
 * A message for the next login screen that survives the protected route's own redirect,
 * which drops navigation state: used after the account is deleted, when the sign-out and
 * the redirect race.
 */
export function flashLoginNotice(message: string): void {
  try {
    window.sessionStorage.setItem(FLASH_KEY, message);
  } catch {
    // Storage blocked: the login screen simply shows no message.
  }
}

function useFlashNotice(): string | null {
  const [message] = useState(() => {
    try {
      return window.sessionStorage.getItem(FLASH_KEY);
    } catch {
      return null;
    }
  });

  useEffect(() => {
    try {
      window.sessionStorage.removeItem(FLASH_KEY);
    } catch {
      // Nothing to clear.
    }
  }, []);

  return message;
}

/** S1 (PRD 9.2): sign in. */
export function LoginPage() {
  const { login, status } = useAuth();
  const registrationEnabled = useRegistrationEnabled();
  const passwordResetEnabled = useAuthConfig().data?.passwordResetEnabled === true;
  const flash = useFlashNotice();
  const notice = (useLocation().state as LoginNotice | null)?.notice ?? flash;
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (status === 'authenticated') return <Navigate to="/" replace />;

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      await login(email, password);
    } catch (caught) {
      const apiError = caught as ApiError;
      setError(
        apiError.code === 'TOO_MANY_REQUESTS'
          ? 'Terlalu banyak percobaan. Coba lagi dalam 15 menit.'
          : 'Email atau password salah.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title="Selamat datang lagi"
      subtitle="Masuk buat lanjut ngatur budget weekend-mu."
      footer={
        registrationEnabled ? (
          <>
            Belum punya akun?{' '}
            <Link to="/register" className="font-semibold text-accent-ink hover:underline">
              Daftar gratis
            </Link>
          </>
        ) : null
      }
    >
      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        <FormNotice message={notice ?? null} />

        <Field label="Email">
          <Input
            type="email"
            autoComplete="username"
            inputMode="email"
            placeholder="kamu@email.com"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </Field>

        <Field label="Password">
          <PasswordInput
            autoComplete="current-password"
            value={password}
            onChange={setPassword}
          />
        </Field>

        {passwordResetEnabled ? (
          <Link
            to="/forgot-password"
            className="-mt-2 self-end text-sm font-semibold text-accent-ink hover:underline"
          >
            Lupa password?
          </Link>
        ) : null}

        <FormError message={error} />

        <Button type="submit" size="lg" className="mt-2" disabled={submitting}>
          {submitting ? 'Masuk…' : 'Masuk'}
        </Button>
      </form>
    </AuthLayout>
  );
}

/** Self-service sign-up, offered only when the server has ALLOW_REGISTRATION on. */
export function RegisterPage() {
  const { register, status } = useAuth();
  const registrationEnabled = useRegistrationEnabled();
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // A new account has no budget yet; Home greets it with the set-up card.
  if (status === 'authenticated') return <Navigate to="/" replace />;

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();

    if (password.length < 8) {
      setError('Password minimal 8 karakter.');
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      await register({ displayName: displayName.trim(), email: email.trim(), password });
    } catch (caught) {
      const apiError = caught as ApiError;
      setError(
        apiError.status === 409
          ? 'Email ini sudah terdaftar. Coba masuk aja.'
          : apiError.code === 'TOO_MANY_REQUESTS'
            ? 'Terlalu banyak percobaan. Coba lagi nanti.'
            : apiError.status === 403
              ? 'Pendaftaran lagi ditutup di server ini.'
              : 'Gagal daftar. Cek lagi isian kamu.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title="Bikin akun baru"
      subtitle="Gratis. Cuma butuh 30 detik."
      footer={
        <>
          Sudah punya akun?{' '}
          <Link to="/login" className="font-semibold text-accent-ink hover:underline">
            Masuk
          </Link>
        </>
      }
    >
      {registrationEnabled === false ? (
        <p className="rounded-2xl bg-surface-2 px-4 py-3.5 text-sm text-ink-2">
          Pendaftaran akun baru lagi ditutup di server ini. Hubungi pengelolanya buat dibikinin
          akun.
        </p>
      ) : (
        <form onSubmit={onSubmit} className="flex flex-col gap-4">
          <Field label="Nama panggilan">
            <Input
              autoComplete="nickname"
              placeholder="Mis. Falah"
              required
              maxLength={100}
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
            />
          </Field>

          <Field label="Email">
            <Input
              type="email"
              autoComplete="email"
              inputMode="email"
              placeholder="kamu@email.com"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </Field>

          <Field label="Password" hint="min. 8 karakter">
            <PasswordInput autoComplete="new-password" value={password} onChange={setPassword} />
          </Field>

          <FormError message={error} />

          <Button
            type="submit"
            size="lg"
            className="mt-2"
            disabled={submitting || registrationEnabled === null}
          >
            {submitting ? 'Bikin akun…' : 'Daftar & mulai'}
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}

export function FormNotice({ message }: { message: string | null }) {
  if (!message) return null;

  return (
    <p className="rounded-2xl bg-pos-soft px-4 py-3 text-sm font-medium text-pos" role="status">
      {message}
    </p>
  );
}

export function FormError({ message }: { message: string | null }) {
  if (!message) return null;

  return (
    <p className="rounded-2xl bg-neg-soft px-4 py-3 text-sm font-medium text-neg" role="alert">
      {message}
    </p>
  );
}

export function PasswordInput({
  value,
  onChange,
  autoComplete,
}: {
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
}) {
  const [visible, setVisible] = useState(false);

  return (
    <span className="relative block">
      <Input
        type={visible ? 'text' : 'password'}
        autoComplete={autoComplete}
        required
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="pr-12"
      />
      <button
        type="button"
        onClick={() => setVisible((current) => !current)}
        aria-label={visible ? 'Sembunyikan password' : 'Tampilkan password'}
        className="absolute top-0 right-0 grid h-full w-12 place-items-center text-ink-3 hover:text-ink-2"
      >
        {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </span>
  );
}

const PERKS: { icon: typeof PiggyBank; text: string }[] = [
  { icon: CalendarHeart, text: 'Jatah harian otomatis dari satu angka budget bulanan' },
  { icon: PartyPopper, text: 'Hemat di hari kerja = weekend makin lega' },
  { icon: PiggyBank, text: 'Tabungan, tagihan, dan piutang di satu tempat' },
];

/**
 * The frame both auth screens share: a violet panel that sells the idea, and the form.
 * Stacked on a phone (panel on top, form in a sheet-like card), side by side on desktop.
 */
export function AuthLayout({
  title,
  subtitle,
  footer,
  children,
}: {
  title: string;
  subtitle: string;
  footer: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="min-h-dvh bg-bg lg:grid lg:grid-cols-2">
      <section className="hero-surface relative overflow-hidden px-6 pt-10 pb-20 lg:flex lg:flex-col lg:justify-between lg:p-14">
        <span aria-hidden className="pointer-events-none absolute -top-24 -right-16 h-72 w-72 rounded-full bg-white/10" />
        <span aria-hidden className="pointer-events-none absolute -bottom-28 -left-20 h-72 w-72 rounded-full bg-white/5" />

        <div className="relative flex items-center gap-2.5">
          <BrandMark className="h-10 w-10 drop-shadow-[0_6px_16px_rgba(20,10,90,0.35)]" />
          <span className="text-lg font-extrabold tracking-tight">Tanggal Tua</span>
        </div>

        <div className="relative mt-8 lg:mt-0">
          <h1 className="max-w-md text-[28px] leading-tight font-extrabold tracking-tight lg:text-[44px]">
            Disiplin di hari kerja, lega pas weekend.
          </h1>
          <ul className="mt-6 hidden flex-col gap-3 sm:flex">
            {PERKS.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-center gap-3 text-[15px] text-white/90">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white/15">
                  <Icon className="h-[18px] w-[18px]" />
                </span>
                {text}
              </li>
            ))}
          </ul>
        </div>

        <p className="relative mt-8 hidden text-sm text-white/60 lg:block">
          Budget weekend-mu ditentukan sama disiplin hari kerja.
        </p>
      </section>

      <main className="relative -mt-10 flex justify-center px-4 pb-10 lg:mt-0 lg:items-center lg:px-10">
        <div className="animate-rise w-full max-w-md rounded-[28px] border border-line/70 bg-surface p-6 shadow-md sm:p-8 lg:border-0 lg:bg-transparent lg:shadow-none">
          <h2 className="title-display text-2xl text-ink">{title}</h2>
          <p className="mt-1 mb-6 text-sm text-ink-2">{subtitle}</p>
          {children}
          {footer ? <p className="mt-6 text-center text-sm text-ink-2">{footer}</p> : null}
        </div>
      </main>
    </div>
  );
}
