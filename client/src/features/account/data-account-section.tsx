import { useQueryClient } from '@tanstack/react-query';
import { Download, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { SectionHead } from '@/components/ui/section';
import { Sheet } from '@/components/ui/sheet';
import { useAuth } from '@/features/auth/auth-context';
import type { LoginNotice } from '@/features/auth/login-page';
import { premiumUntilLabel } from '@/features/premium/plan-badge';
import { ApiError } from '@/lib/api';
import { todayInJakarta } from '@/lib/today';
import {
  DELETE_CONFIRMATION,
  clearAppStorage,
  deleteAccount,
  downloadAccountExport,
} from './account-data';

/** Settings → "Data & akun" (PRD fondasi C.3): take your data with you, or delete it all. */
export function DataAccountSection() {
  const [deleting, setDeleting] = useState(false);

  return (
    <section className="mb-7">
      <SectionHead title="Data & akun" />
      <div className="flex flex-col gap-2">
        <ExportButton variant="secondary" />
        <Button variant="ghost" className="text-neg" onClick={() => setDeleting(true)}>
          <Trash2 className="h-4 w-4" />
          Hapus akun
        </Button>
      </div>
      {deleting ? <DeleteAccountSheet onClose={() => setDeleting(false)} /> : null}
    </section>
  );
}

function ExportButton({ variant }: { variant: 'secondary' | 'soft' }) {
  const [busy, setBusy] = useState(false);

  const run = async () => {
    setBusy(true);
    try {
      await downloadAccountExport(todayInJakarta());
    } catch (error) {
      toast.error(
        error instanceof ApiError && error.code === 'TOO_MANY_REQUESTS'
          ? 'Sudah terlalu sering unduh. Coba lagi nanti.'
          : 'Gagal mengunduh data',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button variant={variant} disabled={busy} onClick={() => void run()}>
      <Download className="h-4 w-4" />
      {busy ? 'Menyiapkan…' : 'Unduh semua data (JSON)'}
    </Button>
  );
}

export function DeleteAccountSheet({ onClose }: { onClose: () => void }) {
  const { user, forgetSession } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const armed = password !== '' && confirmation === DELETE_CONFIRMATION;
  const premiumUntil = user?.plan === 'PREMIUM' ? user.premiumUntil : null;

  const submit = async () => {
    setSubmitting(true);
    setError(null);
    try {
      await deleteAccount(password);
      queryClient.clear();
      clearAppStorage();
      forgetSession();
      const state: LoginNotice = { notice: 'Akun kamu sudah dihapus.' };
      navigate('/login', { replace: true, state });
    } catch (caught) {
      const apiError = caught as ApiError;
      setError(
        apiError.isInvalidPassword
          ? 'Password salah.'
          : apiError.code === 'TOO_MANY_REQUESTS'
            ? 'Terlalu banyak percobaan. Coba lagi dalam 15 menit.'
            : 'Gagal menghapus akun. Coba lagi.',
      );
      setSubmitting(false);
    }
  };

  return (
    <Sheet open onOpenChange={(next) => !next && onClose()} title="Hapus akun">
      <div className="flex flex-col gap-4">
        <div className="rounded-2xl bg-neg-soft px-4 py-3.5 text-sm text-ink">
          <p className="font-semibold text-neg">Ini permanen dan tidak bisa dibatalkan.</p>
          <p className="mt-1.5">Yang ikut terhapus:</p>
          <ul className="mt-1 list-disc pl-5">
            <li>semua dompet, transaksi, dan budget</li>
            <li>tabungan, tagihan, piutang, dan bukti bayar</li>
            {premiumUntil ? (
              <li>
                <strong>sisa Premium kamu</strong> ({premiumUntilLabel(premiumUntil)}), tanpa refund
              </li>
            ) : null}
          </ul>
        </div>

        <p className="text-sm text-ink-2">Mau simpan datanya dulu? Unduh sebelum menghapus.</p>
        <ExportButton variant="soft" />

        <Field label="Password" required>
          <Input
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </Field>
        <Field label={`Ketik ${DELETE_CONFIRMATION} untuk konfirmasi`} required>
          <Input
            autoComplete="off"
            autoCapitalize="characters"
            value={confirmation}
            onChange={(event) => setConfirmation(event.target.value)}
          />
        </Field>

        {error ? (
          <p className="rounded-2xl bg-neg-soft px-4 py-3 text-sm font-medium text-neg" role="alert">
            {error}
          </p>
        ) : null}

        <Button variant="danger" size="lg" disabled={!armed || submitting} onClick={() => void submit()}>
          {submitting ? 'Menghapus…' : 'Hapus akun selamanya'}
        </Button>
      </div>
    </Sheet>
  );
}
