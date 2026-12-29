import { NotificationKind, NotificationSource } from '@prisma/client';
import { Pairable, findPartner } from './pairing';

const row = (
  source: NotificationSource,
  seconds: number,
  extra: Partial<{ amount: number; kind: NotificationKind }> = {},
): Pairable => ({
  source,
  kind: 'SPEND',
  amount: 35_000,
  postedAt: new Date(Date.UTC(2026, 11, 28, 5, 0, seconds)),
  ...extra,
});

describe('findPartner', () => {
  const incoming = row('GOPAY', 0);

  it('pairs the same amount across apps, up to five minutes apart', () => {
    expect(findPartner(incoming, [row('JAGO', 300)])).not.toBeNull();
    expect(findPartner(incoming, [row('JAGO', 301)])).toBeNull();
  });

  it('never pairs within one app: that is two coffees', () => {
    expect(findPartner(incoming, [row('GOPAY', 20)])).toBeNull();
  });

  it('never pairs different amounts, or money out with money in', () => {
    expect(findPartner(incoming, [row('JAGO', 1, { amount: 35_001 })])).toBeNull();
    expect(findPartner(incoming, [row('JAGO', 1, { kind: 'INCOME' })])).toBeNull();
  });

  it('pairs both sides of a top up', () => {
    expect(findPartner(row('GOPAY', 0, { kind: 'TOP_UP' }), [row('JAGO', 1)])).not.toBeNull();
  });

  it('takes the nearest of several', () => {
    const near = row('JAGO', 10);
    expect(findPartner(incoming, [row('JAGO', 90), near])).toBe(near);
  });
});
