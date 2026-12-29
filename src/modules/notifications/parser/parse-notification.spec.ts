import { PaymentMethod } from '@prisma/client';
import {
  DEFAULT_PAYMENT_TEMPLATES,
  PaymentTemplates,
  parseNotification,
} from './parse-notification';

/** Made-up wording: these test the mechanism, not what the real apps write. */
const TEMPLATES: PaymentTemplates = {
  GOPAY: [
    {
      pattern: /^Bayar beres Rp(?<amount>[\d.]+) ke (?<merchant>.+)$/,
      paymentMethod: PaymentMethod.QRIS,
    },
  ],
  JAGO: [
    {
      pattern: /^Uang keluar Rp(?<amount>[\d.]+) ke (?<merchant>.+)$/,
      paymentMethod: PaymentMethod.TRANSFER,
    },
  ],
};

const gopay = (title: string, body: string, templates = TEMPLATES) =>
  parseNotification('GOPAY', title, body, templates);
const jago = (title: string, body: string) => parseNotification('JAGO', title, body, TEMPLATES);

describe('parseNotification', () => {
  it('only trusts wording it has a template for', () => {
    expect(gopay('Bayar beres', 'Rp35.000 ke Kopi Tuku')).toEqual({
      verdict: 'PAYMENT',
      reason: null,
      kind: 'SPEND',
      amount: 35_000,
      merchant: 'Kopi Tuku',
      paymentMethod: 'QRIS',
    });
  });

  it('leaves everything to review while there are no templates', () => {
    const parsed = gopay('Bayar beres', 'Rp35.000 ke Kopi Tuku', DEFAULT_PAYMENT_TEMPLATES);
    expect(parsed).toMatchObject({
      verdict: 'UNSURE',
      reason: 'UNKNOWN_FORMAT',
      amount: 35_000,
      merchant: 'Kopi Tuku',
    });
  });

  it('never trusts Jago paying GoPay, template or not', () => {
    expect(jago('Uang keluar', 'Rp35.000 ke GoPay')).toMatchObject({
      verdict: 'UNSURE',
      reason: 'JAGO_TO_GOPAY',
    });
  });

  it.each([
    ['Pembayaran sebesar Rp 20.000 ke Bakmi GM berhasil.', 'Bakmi GM'],
    ['Kamu bayar di Alfamart pakai GoPay Rp20.000', 'Alfamart'],
    ['Transaksi Rp20.000,00 sukses', null],
  ])('guesses the amount and place in "%s"', (body, merchant) => {
    expect(gopay('Info', body)).toMatchObject({ verdict: 'UNSURE', amount: 20_000, merchant });
  });

  it('sorts top ups and incoming money apart from spending', () => {
    expect(gopay('Top up berhasil', 'Rp50.000 udah masuk')).toMatchObject({ kind: 'TOP_UP' });
    expect(gopay('Cashback', 'Kamu dapat cashback Rp5.000')).toMatchObject({ kind: 'INCOME' });
  });

  it('ignores promos and failed payments', () => {
    expect(gopay('Promo', 'Diskon s/d Rp50.000')).toMatchObject({ reason: 'PROMO' });
    expect(gopay('Makan enak', 'Cuma Rp50rb')).toMatchObject({ reason: 'PROMO' });
    expect(gopay('Bayar gagal', 'Rp35.000 ke Kopi')).toMatchObject({ reason: 'FAILED' });
  });

  it('drops one-time codes and anything without an amount', () => {
    expect(jago('Kode OTP', '123456 untuk transaksi Rp50.000').verdict).toBe('DISCARD');
    expect(jago('Halo', 'Ada fitur baru').verdict).toBe('DISCARD');
  });

  it('keeps a payment that merely warns about sharing a PIN', () => {
    const parsed = gopay('Info', 'Rp35.000 ke Kopi. Jangan bagikan PIN kamu.');
    expect(parsed).toMatchObject({ verdict: 'UNSURE', amount: 35_000 });
  });
});
