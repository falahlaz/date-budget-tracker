import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { useAuthConfig } from '@/features/premium/hooks';
import { ApiError, api } from '@/lib/api';
import { AuthLayout, FormError, FormNotice, PasswordInput, type LoginNotice } from './login-page';

/** How long "Kirim lagi" stays off after a send, so an impatient tap does not burn the cap. */
export const RESEND_COOLDOWN_SECONDS = 60;

const backToLogin = (
  <>
    Ingat passwordnya?{' '}
    <Link to="/login" className="font-semibold text-accent-ink hover:underline">
      Masuk
    </Link>
  </>
);

function ResetUnavailable() {
  return (
    <p className="rounded-2xl bg-surface-2 px-4 py-3.5 text-sm text-ink-2">
      Reset password belum aktif di server ini. Hubungi pengelolanya buat bantu atur ulang password
      kamu.
    </p>
  );
}

/** PRD fondasi B.6: ask for a reset link. The answer never says whether the email exists. */
export function ForgotPasswordPage() {
  const config = useAuthConfig();
  const [email, setEmail] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((seconds) => seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const send = async (address: string) => {
    setSubmitting(true);
    setError(null);
    try {
      await api.post('/auth/forgot-password', { email: address });
      setSentTo(address);
      setCooldown(RESEND_COOLDOWN_SECONDS);
    } catch (caught) {
      const apiError = caught as ApiError;
      setError(
        apiError.code === 'TOO_MANY_REQUESTS'
          ? 'Terlalu banyak percobaan. Coba lagi dalam 15 menit.'
          : apiError.status === 403
            ? 'Reset password belum aktif di server ini.'
            : 'Gagal mengirim. Cek koneksi lalu coba lagi.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    void send(email.trim());
  };

  return (
    <AuthLayout
      title="Lupa password"
      subtitle="Masukkan email akunmu, nanti kami kirim link buat bikin password baru."
      footer={backToLogin}
    >
      {config.data && !config.data.passwordResetEnabled ? (
        <ResetUnavailable />
      ) : sentTo ? (
        <div className="flex flex-col gap-4">
          <FormNotice
            message={`Kalau ${sentTo} terdaftar, link reset sudah kami kirim. Link-nya berlaku 60 menit.`}
          />
          <p className="text-sm text-ink-2">Belum masuk? Cek folder spam juga ya.</p>
          <FormError message={error} />
          <Button
            variant="secondary"
            size="lg"
            disabled={submitting || cooldown > 0}
            onClick={() => void send(sentTo)}
          >
            {cooldown > 0
              ? `Kirim lagi (${cooldown} dtk)`
              : submitting
                ? 'Mengirim…'
                : 'Kirim lagi'}
          </Button>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="flex flex-col gap-4">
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

          <FormError message={error} />

          <Button type="submit" size="lg" className="mt-2" disabled={submitting}>
            {submitting ? 'Mengirim…' : 'Kirim link reset'}
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}

/**
 * Reads `?token=` once, then strips it from the address bar: a link that sits in the
 * history, or in a screenshot of the browser, should not still be a working credential.
 */
function useResetToken(): string | null {
  const [token] = useState(() => new URLSearchParams(window.location.search).get('token'));

  useEffect(() => {
    if (window.location.search) {
      window.history.replaceState(window.history.state, '', window.location.pathname);
    }
  }, []);

  return token;
}

/** PRD fondasi B.6: set a new password from the emailed link. */
export function ResetPasswordPage() {
  const token = useResetToken();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [invalidLink, setInvalidLink] = useState(!token);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();

    if (password.length < 8) {
      setError('Password minimal 8 karakter.');
      return;
    }
    if (password !== confirmation) {
      setError('Konfirmasi password belum sama.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await api.post('/auth/reset-password', { token, newPassword: password });
      const state: LoginNotice = { notice: 'Password baru sudah aktif. Silakan masuk.' };
      navigate('/login', { replace: true, state });
    } catch (caught) {
      const apiError = caught as ApiError;
      if (apiError.details?.some((detail) => detail.field === 'token')) {
        setInvalidLink(true);
      } else {
        setError(
          apiError.code === 'TOO_MANY_REQUESTS'
            ? 'Terlalu banyak percobaan. Coba lagi dalam 15 menit.'
            : apiError.status === 403
              ? 'Reset password belum aktif di server ini.'
              : 'Gagal menyimpan password. Coba lagi.',
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title="Bikin password baru"
      subtitle="Setelah ini, semua perangkat yang masih login akan keluar."
      footer={backToLogin}
    >
      {invalidLink ? (
        <div className="flex flex-col gap-4">
          <FormError message="Link ini sudah tidak berlaku. Mungkin sudah dipakai, sudah lewat 60 menit, atau ada link yang lebih baru." />
          <Button size="lg" onClick={() => navigate('/forgot-password', { replace: true })}>
            Minta link baru
          </Button>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="flex flex-col gap-4">
          <Field label="Password baru" hint="min. 8 karakter">
            <PasswordInput autoComplete="new-password" value={password} onChange={setPassword} />
          </Field>
          <Field label="Ulangi password baru">
            <PasswordInput
              autoComplete="new-password"
              value={confirmation}
              onChange={setConfirmation}
            />
          </Field>

          <FormError message={error} />

          <Button type="submit" size="lg" className="mt-2" disabled={submitting}>
            {submitting ? 'Menyimpan…' : 'Simpan password baru'}
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}
