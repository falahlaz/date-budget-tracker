import { Archive, CalendarClock, ChevronRight, Crown, HandCoins, LogOut, Plus, Target, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useState } from 'react';
import { toast } from 'sonner';
import { Avatar, PageHeader } from '@/components/app-shell';
import { Card } from '@/components/ui/card';
import { CategoryIcon } from '@/components/ui/category-icon';
import { Button } from '@/components/ui/button';
import { LoadingBlock } from '@/components/ui/feedback';
import { Field, Input } from '@/components/ui/input';
import { SectionHead, Segmented } from '@/components/ui/section';
import { Sheet } from '@/components/ui/sheet';
import { DataAccountSection } from '@/features/account/data-account-section';
import { useAuth } from '@/features/auth/auth-context';
import { DeviceTokensSection } from '@/features/notifications/device-tokens-section';
import { PlanBadge } from '@/features/premium/plan-badge';
import { WALLET_TYPE_LABELS } from '@/features/wallets/wallet-type';
import { ApiError, api } from '@/lib/api';
import { useTheme, type ThemePreference } from '@/lib/theme';
import type { WalletType } from '@/types/api';
import { useArchiveCategory, useCategories, useCreateCategory } from './hooks';

const APP_VERSION = '1.0.0';

/**
 * Mirrors UNCATEGORISED_COLOR on the server (reports/engine/aggregate.ts).
 *
 * It is only the *starting* value of the picker: a category left on it would be
 * indistinguishable from uncategorised spend in the donut, so the palette deliberately
 * excludes it and the server picks a real colour when none is sent.
 */
const UNCATEGORISED_COLOR = '#6E7290';

const THEME_OPTIONS: ReadonlyArray<{ value: ThemePreference; label: string }> = [
  { value: 'light', label: 'Terang' },
  { value: 'dark', label: 'Gelap' },
  { value: 'system', label: 'Sistem' },
];

/** S9 Settings (PRD 9.2): categories, password, sign out, version. */
/**
 * Spending and withdrawal categories are separate vocabularies (PRD v2 9.4), and both need
 * managing here. Without the switch, the savings palette seeded with the first savings
 * wallet could never be renamed, recoloured or archived from anywhere in the app.
 */
const CATEGORY_SCOPES: ReadonlyArray<{ value: WalletType; label: string }> = [
  { value: 'DATE_BUDGET', label: WALLET_TYPE_LABELS.DATE_BUDGET },
  { value: 'SAVINGS', label: WALLET_TYPE_LABELS.SAVINGS },
];

export function SettingsPage() {
  const { user, logout } = useAuth();
  const [scope, setScope] = useState<WalletType>('DATE_BUDGET');
  const categories = useCategories(scope);
  const createCategory = useCreateCategory();
  const archiveCategory = useArchiveCategory();

  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState(UNCATEGORISED_COLOR);
  const [changingPassword, setChangingPassword] = useState(false);
  const { preference, resolved, setTheme } = useTheme();

  const addCategory = async () => {
    try {
      await createCategory.mutateAsync({ name: newName.trim(), color: newColor, walletType: scope });
      toast.success('Kategori ditambahkan');
      setNewName('');
      setAdding(false);
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Gagal menambah kategori');
    }
  };

  return (
    <>
      <PageHeader title="Pengaturan" chrome={false} />

      {user ? (
        <Card className="mb-6 flex items-center gap-4">
          <Avatar name={user.displayName} className="h-14 w-14 text-lg" />
          <div className="min-w-0">
            <div className="truncate text-lg font-bold text-ink">{user.displayName}</div>
            <div className="truncate text-sm text-ink-3">{user.email}</div>
            <PlanBadge user={user} className="mt-1.5" />
          </div>
        </Card>
      ) : null}

      {/* Bills and loans belong to the user, not to a wallet, so they have no tab of their
          own on a phone. Without these rows the only way in was a card halfway down Home. */}
      <section className="mb-7 lg:hidden">
        <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line/70 bg-surface shadow-sm">
          <MenuLink to="/bills" icon={CalendarClock} color="var(--accent)" label="Tagihan" hint="Cicilan, langganan, utilitas" />
          <MenuLink to="/loans" icon={HandCoins} color="var(--warn)" label="Piutang" hint="Uang yang lagi dipinjem orang" />
          <MenuLink to="/budget" icon={Target} color="var(--pos)" label="Budget bulanan" hint="Atur jatah per bulan" />
        </ul>
      </section>

      <section className="mb-7">
        <SectionHead
          title="Tampilan"
          action={
            <Segmented
              label="Tema"
              value={preference}
              onChange={setTheme}
              options={THEME_OPTIONS}
            />
          }
        />
        <p className="text-xs text-ink-3">
          {preference === 'system'
            ? `Ikut setelan perangkat — sekarang ${resolved === 'dark' ? 'gelap' : 'terang'}.`
            : 'Pilihan ini menang atas setelan perangkat.'}
        </p>
      </section>

      <section className="mb-7">
        <SectionHead
          title="Kategori"
          action={
            <div className="flex items-center gap-2">
              <Segmented label="Jenis kategori" value={scope} onChange={setScope} options={CATEGORY_SCOPES} />
              <Button
                variant="secondary"
                size="icon"
                onClick={() => setAdding(true)}
                aria-label="Tambah kategori"
              >
                <Plus className="h-4 w-4" />
              </Button>
            </div>
          }
        />
        <p className="mb-2 text-xs text-ink-3">
          {scope === 'SAVINGS'
            ? 'Kategori buat alasan penarikan tabungan. Terpisah dari kategori pengeluaran.'
            : 'Kategori yang diarsip ga muncul lagi pas nyatat, tapi pengeluaran lama tetap kebaca.'}
        </p>

        {categories.isLoading ? (
          <LoadingBlock />
        ) : (
          <ul className="divide-y divide-line rounded-lg border border-line/70 bg-surface px-4 shadow-sm">
            {(categories.data ?? []).map((category) => (
              <li key={category.id} className="flex items-center gap-3 py-2">
                <CategoryIcon icon={category.icon} color={category.color} size="sm" />
                <span className="flex-1 text-[15px] font-medium text-ink">{category.name}</span>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Arsipkan ${category.name}`}
                  onClick={() => {
                    archiveCategory.mutate(category.id);
                    toast.success(`${category.name} diarsipkan`);
                  }}
                >
                  <Archive className="h-4 w-4" />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <DeviceTokensSection />

      <section className="mb-7">
        <SectionHead title="Akun" />
        <ul className="mb-3 overflow-hidden rounded-lg border border-line/70 bg-surface shadow-sm">
          <MenuLink
            to="/premium"
            icon={Crown}
            color="var(--butter)"
            label="Premium"
            hint={user?.plan === 'PREMIUM' ? 'Paket dan pemakaian kamu' : 'Scan tanpa batas dan fitur lain'}
          />
        </ul>
        <div className="flex flex-col gap-2">
          <Button variant="secondary" onClick={() => setChangingPassword(true)}>
            Ganti password
          </Button>
          <Button variant="ghost" className="text-neg" onClick={() => void logout()}>
            <LogOut className="h-4 w-4" />
            Keluar
          </Button>
        </div>
      </section>

      <DataAccountSection />

      <p className="text-center text-xs text-ink-3">Tanggal Tua v{APP_VERSION}</p>

      <Sheet
        open={adding}
        onOpenChange={setAdding}
        title={scope === 'SAVINGS' ? 'Kategori penarikan baru' : 'Kategori baru'}
      >
        <div className="flex flex-col gap-4">
          <Field label="Nama" required>
            <Input
              value={newName}
              maxLength={50}
              onChange={(event) => setNewName(event.target.value)}
            />
          </Field>
          <Field label="Warna" hint="dipakai di chart">
            <Input
              type="color"
              value={newColor}
              onChange={(event) => setNewColor(event.target.value.toUpperCase())}
              className="h-12 w-20 p-1"
            />
          </Field>
          <Button
            size="lg"
            onClick={addCategory}
            disabled={newName.trim() === '' || createCategory.isPending}
          >
            Tambah
          </Button>
        </div>
      </Sheet>

      {changingPassword ? <ChangePasswordSheet onClose={() => setChangingPassword(false)} /> : null}
    </>
  );
}

function ChangePasswordSheet({ onClose }: { onClose: () => void }) {
  const { logout } = useAuth();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const submit = async () => {
    setSubmitting(true);
    try {
      await api.post<void>('/auth/change-password', { currentPassword, newPassword });
      // Every refresh token is revoked server-side, so this session has to end too.
      toast.success('Password diganti. Masuk lagi ya.');
      await logout();
    } catch (error) {
      toast.error(
        error instanceof ApiError && error.isInvalidPassword
          ? 'Password sekarang salah.'
          : error instanceof ApiError
            ? error.message
            : 'Gagal mengganti password',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Sheet open onOpenChange={(next) => !next && onClose()} title="Ganti password">
      <div className="flex flex-col gap-4">
        <Field label="Password sekarang" required>
          <Input
            type="password"
            autoComplete="current-password"
            value={currentPassword}
            onChange={(event) => setCurrentPassword(event.target.value)}
          />
        </Field>
        <Field label="Password baru" hint="min 8 karakter" required>
          <Input
            type="password"
            autoComplete="new-password"
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
          />
        </Field>
        <p className="text-xs text-ink-2">Semua perangkat yang lagi login bakal ikut keluar.</p>
        <Button size="lg" onClick={submit} disabled={newPassword.length < 8 || submitting}>
          {submitting ? 'Menyimpan…' : 'Ganti password'}
        </Button>
      </div>
    </Sheet>
  );
}

function MenuLink({
  to,
  icon,
  color,
  label,
  hint,
}: {
  to: string;
  icon: LucideIcon;
  color: string;
  label: string;
  hint: string;
}) {
  return (
    <li>
      <Link to={to} data-tap className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-surface-2">
        <CategoryIcon icon={null} color={color} fallback={icon} size="sm" />
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold text-ink">{label}</span>
          <span className="block truncate text-xs text-ink-3">{hint}</span>
        </span>
        <ChevronRight className="h-4 w-4 text-ink-3" aria-hidden />
      </Link>
    </li>
  );
}
