import type { PremiumFeature, QuotaSnapshot } from '@/types/api';

const MONTH_NAMES = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

/** What each paywall says, by the feature named in the 402 (PRD fondasi A.7). */
export const PAYWALL_COPY: Record<PremiumFeature, { title: string; body: string }> = {
  receipt_scan: {
    title: 'Scan struk tanpa batas',
    body: 'Akun gratis dapat 10 scan bukti bayar per bulan. Dengan Premium, scan sebanyak yang kamu mau.',
  },
};

export const GENERIC_PAYWALL = {
  title: 'Fitur ini khusus Premium',
  body: 'Upgrade ke Premium buat buka fitur ini.',
};

export function paywallCopy(feature: string | undefined): { title: string; body: string } {
  return feature && feature in PAYWALL_COPY
    ? PAYWALL_COPY[feature as PremiumFeature]
    : GENERIC_PAYWALL;
}

/** What Premium gives today, and what is coming -- labelled honestly as coming. */
export const PREMIUM_BENEFITS: ReadonlyArray<{ title: string; hint: string; soon?: boolean }> = [
  { title: 'Scan struk tanpa batas', hint: 'Gratis cuma 10 scan per bulan' },
  { title: 'Ekspor laporan ke Excel & PDF', hint: 'Rekap bulanan siap dibagikan', soon: true },
  { title: 'Dompet bersama pasangan', hint: 'Catat budget kencan berdua', soon: true },
  { title: 'Pengingat tagihan', hint: 'Notifikasi sebelum jatuh tempo', soon: true },
];

/** Lifetime is stored as the end of 2099 (PRD fondasi A.1); anything past 2090 reads as it. */
const LIFETIME_YEAR = 2090;

/** `31 Desember 2026` in WIB, or `Seumur hidup`. */
export function formatPremiumUntil(iso: string): string {
  const date = new Date(iso);
  const [year, month, day] = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' })
    .format(date)
    .split('-')
    .map(Number);

  if (year >= LIFETIME_YEAR) return 'Seumur hidup';
  return `${day} ${MONTH_NAMES[month - 1]} ${year}`;
}

/** `1 Januari`, from a `YYYY-MM-DD` reset date. */
export function formatResetDay(resetsOn: string): string {
  const [, month, day] = resetsOn.split('-').map(Number);
  return `${day} ${MONTH_NAMES[month - 1]}`;
}

/** How many uses are left, or `null` when there is no limit. */
export function remainingQuota(quota: Pick<QuotaSnapshot, 'used' | 'limit'>): number | null {
  return quota.limit === null ? null : Math.max(quota.limit - quota.used, 0);
}
