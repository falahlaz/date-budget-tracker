import { ScanLine } from 'lucide-react';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Chip, ChipWrap } from '@/components/ui/chip';
import { Field } from '@/components/ui/input';
import { SCAN_PROVIDERS, SCAN_PROVIDER_LABELS, type ScanProvider, type ScanResult } from '@/types/api';
import { useAccountUsage, useRecordQuota, useRefreshUsage } from '@/features/premium/hooks';
import { PaywallSheet } from '@/features/premium/paywall-sheet';
import { formatResetDay, remainingQuota } from '@/features/premium/premium-copy';
import { ApiError } from '@/lib/api';
import { useScanReceipt } from './hooks';
import { scanErrorMessage } from './receipt-scan';

/**
 * "Isi dari bukti bayar": the upload half of quick add.
 *
 * The provider is picked before the file, never guessed -- each app lays its receipt out
 * differently and the server reads each with its own parser. The image goes to the server
 * once, is read in memory, and is not kept anywhere; the file input is cleared right away
 * so the page does not hold on to it either.
 *
 * Scans are metered (PRD fondasi D.5): a free account sees what is left this month, and once
 * it is gone the picker turns into the paywall. Typing the expense by hand never is.
 */
export function ReceiptScanPanel({ onScanned }: { onScanned: (result: ScanResult) => void }) {
  const [open, setOpen] = useState(false);
  const [provider, setProvider] = useState<ScanProvider | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [paywallOpen, setPaywallOpen] = useState(false);
  const scan = useScanReceipt();
  const usage = useAccountUsage();
  const recordQuota = useRecordQuota();
  const refreshUsage = useRefreshUsage();

  const quota = usage.data?.features.receipt_scan;
  const left = quota ? remainingQuota(quota) : null;
  const exhausted = left === 0;
  const resetDay = usage.data ? formatResetDay(usage.data.resetsOn) : null;

  if (!open) {
    return (
      <Button variant="secondary" onClick={() => setOpen(true)}>
        <ScanLine aria-hidden className="h-4 w-4" />
        Isi dari bukti bayar
      </Button>
    );
  }

  const onFile = async (file: File | undefined) => {
    if (inputRef.current) inputRef.current.value = '';
    if (!file || !provider) return;

    try {
      const result = await scan.mutateAsync({ provider, file });
      if (result.quota) recordQuota('receipt_scan', result.quota);
      onScanned(result);
      setOpen(false);
    } catch (error) {
      if (error instanceof ApiError && error.isPremiumRequired) {
        // Used up elsewhere (another device): the cached count is behind, not the server.
        void refreshUsage();
        setPaywallOpen(true);
        return;
      }
      toast.error(scanErrorMessage(error));
    }
  };

  return (
    <div className="flex flex-col gap-3 rounded-md border border-line bg-surface-2 p-3.5">
      <Field label="Bukti dari" required>
        <ChipWrap>
          {SCAN_PROVIDERS.map((option) => (
            <Chip
              key={option}
              selected={provider === option}
              onClick={() => setProvider(option)}
              disabled={scan.isPending}
            >
              {SCAN_PROVIDER_LABELS[option]}
            </Chip>
          ))}
        </ChipWrap>
      </Field>

      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        aria-label="Gambar bukti bayar"
        onChange={(event) => void onFile(event.target.files?.[0])}
      />

      <div className="flex gap-2">
        {/* Secondary on purpose: Simpan stays the one accent action of the sheet. */}
        {exhausted ? (
          <Button variant="secondary" className="flex-1" onClick={() => setPaywallOpen(true)}>
            Kuota scan bulan ini habis
          </Button>
        ) : (
          <Button
            variant="secondary"
            className="flex-1"
            disabled={provider === null || scan.isPending}
            onClick={() => inputRef.current?.click()}
          >
            {scan.isPending ? 'Membaca bukti…' : provider === null ? 'Pilih bukti dulu' : 'Pilih gambar'}
          </Button>
        )}
        <Button variant="ghost" disabled={scan.isPending} onClick={() => setOpen(false)}>
          Isi manual
        </Button>
      </div>

      {quota && left !== null ? (
        <p className="text-xs font-medium text-ink-2">
          {exhausted
            ? `Kamu masih bisa mencatat manual. Kuota balik lagi tanggal ${resetDay}.`
            : `Sisa scan bulan ini: ${left} dari ${quota.limit}`}
        </p>
      ) : null}

      <p className="text-xs text-ink-3">
        Gambarnya cuma dibaca buat ngisi form, nggak disimpan. Hasilnya dicek dulu sebelum
        disimpan.
      </p>

      <PaywallSheet
        feature="receipt_scan"
        open={paywallOpen}
        onClose={() => setPaywallOpen(false)}
        note={resetDay ? `Kamu tetap bisa mencatat manual. Kuota gratis balik lagi tanggal ${resetDay}.` : undefined}
      />
    </div>
  );
}
