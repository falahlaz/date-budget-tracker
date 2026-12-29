import { describe, expect, it } from 'vitest';
import type { PaymentNotification } from '@/types/api';
import { sourcesLine, statusLine } from './notification-labels';

const message = (id: number, source: 'GOPAY' | 'JAGO') => ({
  id,
  source,
  title: '',
  body: '',
  postedAt: '2026-12-28T05:00:00.000Z',
});

const item = (extra: Partial<PaymentNotification>): PaymentNotification => ({
  id: 1,
  source: 'GOPAY',
  status: 'NEEDS_REVIEW',
  reason: null,
  kind: 'SPEND',
  amount: 35_000,
  merchant: null,
  paymentMethod: null,
  postedAt: '2026-12-28T05:00:00.000Z',
  occurredOn: '2026-12-28',
  suggestedCategoryId: null,
  transactionId: null,
  messages: [message(1, 'GOPAY')],
  ...extra,
});

describe('notification labels', () => {
  it('says why something is waiting', () => {
    expect(statusLine(item({ reason: 'JAGO_TO_GOPAY' }))).toMatch(/top up/);
  });

  it('tells a recorded payment from one whose transaction was deleted', () => {
    expect(statusLine(item({ status: 'RECORDED', transactionId: 9 }))).toBe('Tercatat');
    expect(statusLine(item({ status: 'RECORDED' }))).toMatch(/dihapus/);
  });

  it('names both apps of a merged payment', () => {
    const messages = [message(1, 'JAGO'), message(2, 'GOPAY')];
    expect(sourcesLine(item({ messages }))).toBe('Jago + GoPay');
  });
});
