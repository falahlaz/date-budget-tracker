import { NotificationKind, NotificationSource, PaymentMethod } from '@prisma/client';
import { cleanName, parseRupiahDigits } from '@/modules/scan/parsers/common';

/** Why a notification was not recorded on its own. The client words each one. */
export type NotificationReason =
  | 'UNKNOWN_FORMAT'
  | 'JAGO_TO_GOPAY'
  | 'TOP_UP'
  | 'INCOME'
  | 'PROMO'
  | 'FAILED'
  | 'RECORD_FAILED'
  | 'SPLIT'
  | 'DISMISSED';

/**
 * `PAYMENT` may be recorded unattended, `UNSURE` waits for the user, `IGNORE` is kept but
 * not shown as waiting, and `DISCARD` is not payment news at all and must not be stored.
 */
export type Verdict = 'PAYMENT' | 'UNSURE' | 'IGNORE' | 'DISCARD';

export interface ParsedNotification {
  verdict: Verdict;
  reason: NotificationReason | null;
  kind: NotificationKind;
  amount: number;
  merchant: string | null;
  paymentMethod: PaymentMethod | null;
}

/**
 * The exact wording of a successful payment in one app.
 *
 * `pattern` runs on the title and body joined by one space, and must have the named groups
 * `amount` (the digits after "Rp") and `merchant`. Anchor it: a match is money written to
 * the budget with nobody looking.
 */
export interface PaymentTemplate {
  pattern: RegExp;
  paymentMethod: PaymentMethod;
}

export type PaymentTemplates = Record<NotificationSource, readonly PaymentTemplate[]>;

export const PAYMENT_TEMPLATES = Symbol('PAYMENT_TEMPLATES');

/**
 * Empty on purpose. A template is only added from the text of a real notification, never
 * from a guess at one; until then everything goes to review.
 */
export const DEFAULT_PAYMENT_TEMPLATES: PaymentTemplates = {
  GOPAY: [],
  JAGO: [],
};

/** Words that sit next to a one-time code; see `carriesSecretCode`. */
const SECRET = /\b(otp|kode\s+(verifikasi|rahasia|akses)|verification\s+code|pin)\b/i;
const FAILED = /\b(gagal|ditolak|dibatalkan|kedaluwarsa|failed|declined)\b/i;
const PROMO = /\b(promo|voucher|diskon|s\/d|hingga|kesempatan|yuk|klaim)\b/i;
/** "Rp50rb" is how adverts write money; receipts print every digit. */
const SHORTHAND_AMOUNT = /\b(?:rp|idr)\s?\.?\s?[\d.,]+\s?(rb|ribu|k|jt|juta)\b/i;
const TOP_UP = /\b(top[\s-]?up|isi\s+saldo)\b/i;
const INCOME = /\b(menerima|diterima|terima|masuk|cashback|refund|dikembalikan)\b/i;
const GOPAY_NAME = /\bgo-?pay\b/i;
const AMOUNT = /\b(?:rp|idr)\s?\.?\s?(\d[\d.,]*)/i;
/** "ke X" / "di X", up to whatever normally follows a name in a sentence. */
const COUNTERPARTY =
  /\b(?:ke|di|kepada)\s+(.+?)(?=\s+(?:sebesar|senilai|berhasil|sukses|pada|dengan|pakai|menggunakan|dari|via|telah|sudah|rp|idr)\b|[.!,;](?:\s|$)|$)/i;

const DISCARDED: ParsedNotification = {
  verdict: 'DISCARD',
  reason: null,
  kind: NotificationKind.SPEND,
  amount: 0,
  merchant: null,
  paymentMethod: null,
};

/** Reads one notification. Pure: what to do about it is the service's business. */
export function parseNotification(
  source: NotificationSource,
  title: string,
  body: string,
  templates: PaymentTemplates,
): ParsedNotification {
  const text = `${title} ${body}`.replace(/\s+/g, ' ').trim();
  if (carriesSecretCode(text)) return DISCARDED;

  const amountMatch = AMOUNT.exec(text);
  const amount = amountMatch ? parseRupiahDigits(amountMatch[1]) : null;
  if (amount === null) return DISCARDED;

  const guess = {
    kind: guessKind(text),
    amount,
    merchant: cleanName(COUNTERPARTY.exec(body.replace(/\s+/g, ' ').trim())?.[1]),
    paymentMethod: guessPaymentMethod(source, text),
  };

  if (FAILED.test(text)) return { ...guess, verdict: 'IGNORE', reason: 'FAILED' };

  for (const template of templates[source]) {
    const groups = template.pattern.exec(text)?.groups;
    const exact = groups?.amount ? parseRupiahDigits(groups.amount) : null;
    if (exact === null) continue;

    const known = {
      kind: NotificationKind.SPEND,
      amount: exact,
      merchant: cleanName(groups?.merchant),
      paymentMethod: template.paymentMethod,
    };
    // Jago paying GoPay is a top up or the funding half of a GoPay payment. Alone, the
    // text cannot say which, however well its format is known.
    return isJagoToGopay(source, text)
      ? { ...known, verdict: 'UNSURE', reason: 'JAGO_TO_GOPAY' }
      : { ...known, verdict: 'PAYMENT', reason: null };
  }

  if (PROMO.test(text) || SHORTHAND_AMOUNT.test(text)) {
    return { ...guess, verdict: 'IGNORE', reason: 'PROMO' };
  }
  if (guess.kind === NotificationKind.TOP_UP) {
    return { ...guess, verdict: 'UNSURE', reason: 'TOP_UP' };
  }
  if (isJagoToGopay(source, text)) {
    return { ...guess, verdict: 'UNSURE', reason: 'JAGO_TO_GOPAY' };
  }
  if (guess.kind === NotificationKind.INCOME) {
    return { ...guess, verdict: 'UNSURE', reason: 'INCOME' };
  }
  return { ...guess, verdict: 'UNSURE', reason: 'UNKNOWN_FORMAT' };
}

/**
 * A one-time code must never reach the database. The word alone is not enough to drop a
 * notification, though: "jangan bagikan PIN" is a normal footer on a real payment.
 */
function carriesSecretCode(text: string): boolean {
  const withoutAmounts = text.replace(new RegExp(AMOUNT, 'gi'), ' ');
  return SECRET.test(text) && /\b\d{4,8}\b/.test(withoutAmounts);
}

function isJagoToGopay(source: NotificationSource, text: string): boolean {
  return source === NotificationSource.JAGO && GOPAY_NAME.test(text);
}

function guessKind(text: string): NotificationKind {
  if (TOP_UP.test(text)) return NotificationKind.TOP_UP;
  return INCOME.test(text) ? NotificationKind.INCOME : NotificationKind.SPEND;
}

function guessPaymentMethod(source: NotificationSource, text: string): PaymentMethod | null {
  if (/\bqris\b/i.test(text)) return PaymentMethod.QRIS;
  if (source === NotificationSource.GOPAY) return PaymentMethod.EWALLET;
  if (/\bkartu\b/i.test(text)) return PaymentMethod.DEBIT;
  if (/\btransfer\b/i.test(text)) return PaymentMethod.TRANSFER;
  return null;
}
