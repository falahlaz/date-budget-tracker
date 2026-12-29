import type { NotificationReason, NotificationSource, PaymentNotification } from '@/types/api';

export const SOURCE_LABELS: Record<NotificationSource, string> = {
  GOPAY: 'GoPay',
  JAGO: 'Jago',
};

const REASON_LABELS: Record<NotificationReason, string> = {
  UNKNOWN_FORMAT: 'Format notifnya belum dikenal, cek dulu angkanya',
  JAGO_TO_GOPAY: 'Jago ke GoPay: bisa top up, bisa juga pembayaran',
  TOP_UP: 'Kayaknya top up, bukan pengeluaran',
  INCOME: 'Kayaknya uang masuk',
  PROMO: 'Dikira promo',
  FAILED: 'Transaksinya gagal',
  RECORD_FAILED: 'Nggak bisa dicatat otomatis ke dompet utama',
  SPLIT: 'Dipisah dari transaksi lain',
  DISMISSED: 'Lo abaikan',
};

/** The line under an item: what became of it, or why it is waiting. */
export function statusLine(item: PaymentNotification): string {
  if (item.status === 'RECORDED') {
    return item.transactionId === null ? 'Tercatat, tapi udah dihapus' : 'Tercatat';
  }
  return item.reason ? REASON_LABELS[item.reason] : 'Perlu dicek';
}

export function sourcesLine(item: PaymentNotification): string {
  return [...new Set(item.messages.map((message) => SOURCE_LABELS[message.source]))].join(' + ');
}
