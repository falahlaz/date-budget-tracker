import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { SectionHead } from '@/components/ui/section';
import { Sheet } from '@/components/ui/sheet';
import { ApiError } from '@/lib/api';
import type { DeviceToken } from '@/types/api';
import { useCreateDeviceToken, useDeviceTokens, useRevokeDeviceToken } from './hooks';

const moment = new Intl.DateTimeFormat('id-ID', {
  timeZone: 'Asia/Jakarta',
  dateStyle: 'medium',
  timeStyle: 'short',
});

/** Settings: which phones may send payment notifications in. */
export function DeviceTokensSection() {
  const devices = useDeviceTokens();
  const create = useCreateDeviceToken();
  const revoke = useRevokeDeviceToken();

  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  /** Held only while the sheet is open: the server cannot show it a second time. */
  const [token, setToken] = useState<string | null>(null);
  const [revoking, setRevoking] = useState<DeviceToken | null>(null);

  const close = () => {
    setOpen(false);
    setName('');
    setToken(null);
  };

  const submit = async () => {
    try {
      setToken((await create.mutateAsync(name.trim())).token);
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Gagal membuat token');
    }
  };

  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success('Token disalin');
    } catch {
      toast.error('Nggak bisa nyalin, blok teksnya lalu salin manual');
    }
  };

  const confirmRevoke = async (device: DeviceToken) => {
    try {
      await revoke.mutateAsync(device.id);
      toast.success(`${device.name} dicabut`);
      setRevoking(null);
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Gagal mencabut token');
    }
  };

  return (
    <section className="mb-7">
      <SectionHead
        title="Catat otomatis"
        action={
          <Button
            variant="secondary"
            size="icon"
            aria-label="Tambah HP"
            onClick={() => setOpen(true)}
          >
            <Plus className="h-4 w-4" />
          </Button>
        }
      />
      <p className="mb-2 text-[11.5px] text-ink-3">
        HP yang boleh ngirim notif pembayaran ke sini.{' '}
        <Link to="/notifications" className="font-medium text-accent-ink">
          Lihat pembayaran
        </Link>
      </p>

      <ul className="divide-y divide-line">
        {(devices.data ?? []).map((device) => (
          <li key={device.id} className="flex items-center gap-3 py-2">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm text-ink">{device.name}</p>
              <p className="text-[11.5px] text-ink-3">
                {device.lastUsedAt
                  ? `Terakhir ngirim ${moment.format(new Date(device.lastUsedAt))}`
                  : 'Belum pernah ngirim'}
              </p>
            </div>
            <Button
              variant="ghost"
              size="icon"
              aria-label={`Cabut ${device.name}`}
              onClick={() => setRevoking(device)}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </li>
        ))}
      </ul>

      <Sheet open={open} onOpenChange={(next) => !next && close()} title="Tambah HP">
        {token === null ? (
          <div className="flex flex-col gap-4">
            <Field label="Nama HP" required>
              <Input value={name} maxLength={60} onChange={(event) => setName(event.target.value)} />
            </Field>
            <Button
              size="lg"
              onClick={() => void submit()}
              disabled={name.trim() === '' || create.isPending}
            >
              Buat token
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <p className="text-[13px] text-ink-2">
              Tempel token ini di MacroDroid. Cuma muncul sekali, jadi salin sebelum ditutup.
            </p>
            <code className="rounded-md bg-surface-2 p-3 text-xs break-all text-ink select-all">
              {token}
            </code>
            <Button size="lg" onClick={() => void copy(token)}>
              Salin token
            </Button>
          </div>
        )}
      </Sheet>

      <Sheet
        open={revoking !== null}
        onOpenChange={(next) => !next && setRevoking(null)}
        title={`Cabut ${revoking?.name ?? ''}?`}
        description="HP ini nggak bisa ngirim notif lagi. Transaksi yang udah tercatat tetap ada."
      >
        <Button
          size="lg"
          variant="danger"
          className="w-full"
          disabled={revoke.isPending}
          onClick={() => revoking && void confirmRevoke(revoking)}
        >
          Cabut
        </Button>
      </Sheet>
    </section>
  );
}
