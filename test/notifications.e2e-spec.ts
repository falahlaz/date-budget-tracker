import { PaymentMethod } from '@prisma/client';
import {
  PAYMENT_TEMPLATES,
  PaymentTemplates,
} from '@/modules/notifications/parser/parse-notification';
import { Harness, createHarness, firstCategoryId } from './app-harness';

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

const TODAY = '2026-12-28';
/** The harness clock stands at noon; this is `minutes` before it. */
const ago = (minutes: number) => new Date(`${TODAY}T12:00:00+07:00`).getTime() - minutes * 60_000;

describe('Payment notifications (e2e)', () => {
  let harness: Harness;
  let token: string;

  beforeAll(async () => {
    harness = await createHarness({
      today: TODAY,
      configure: (builder) => builder.overrideProvider(PAYMENT_TEMPLATES).useValue(TEMPLATES),
    });
    const device = await authed('post', '/api/device-tokens').send({ name: 'HP' }).expect(201);
    token = device.body.token;
  }, 60_000);

  afterAll(() => harness?.close());

  beforeEach(async () => {
    await harness.prisma.paymentNotification.deleteMany();
    await harness.prisma.transaction.deleteMany();
  });

  const authed = (method: 'get' | 'post' | 'patch' | 'delete', path: string) =>
    harness.http()[method](path).set('Authorization', harness.auth);

  const send = (source: string, text: string, at: number = ago(30), bearer = token) =>
    harness
      .http()
      .post('/api/ingest/notifications')
      .query({ source, at: String(at) })
      .set('Authorization', `Bearer ${bearer}`)
      .set('Content-Type', 'text/plain')
      .send(text);

  const GOPAY_KOPI = 'Bayar beres\nRp35.000 ke Kopi Tuku';
  const JAGO_GOPAY = 'Uang keluar\nRp35.000 ke GoPay';

  const spends = () => harness.prisma.transaction.findMany({ where: { deletedAt: null } });
  const list = async (view: 'review' | 'history') =>
    (await authed('get', `/api/payment-notifications?view=${view}`).expect(200)).body;

  describe('device tokens', () => {
    it('only open the ingest door, and a session does not open it', async () => {
      await harness
        .http()
        .get('/api/transactions')
        .set('Authorization', `Bearer ${token}`)
        .expect(401);
      await send('GOPAY', GOPAY_KOPI, ago(1), harness.auth.replace('Bearer ', '')).expect(401);
      await send('GOPAY', GOPAY_KOPI, ago(1), 'dbt_wrong').expect(401);
      expect(await spends()).toHaveLength(0);
    });

    it('are never listed in the clear, and stop working once revoked', async () => {
      const made = await authed('post', '/api/device-tokens').send({ name: 'Lama' }).expect(201);
      const listed = await authed('get', '/api/device-tokens').expect(200);
      expect(JSON.stringify(listed.body)).not.toContain(made.body.token);

      await authed('delete', `/api/device-tokens/${made.body.id}`).expect(204);
      await send('GOPAY', GOPAY_KOPI, ago(1), made.body.token).expect(401);
    });
  });

  it('records a payment it recognises, with the category last used there', async () => {
    const categoryId = await firstCategoryId(harness);
    await authed('post', '/api/transactions')
      .send({ occurredOn: '2026-12-20', amount: 1_000, merchant: 'kopi tuku', categoryId })
      .expect(201);

    const response = await send('GOPAY', GOPAY_KOPI).expect(200);
    expect(response.body.status).toBe('RECORDED');

    expect((await spends()).find((row) => row.amount === 35_000)).toMatchObject({
      merchant: 'Kopi Tuku',
      paymentMethod: 'QRIS',
      kind: 'SPEND',
      categoryId,
      occurredOn: new Date(`${TODAY}T00:00:00Z`),
    });
  });

  it('dates a payment by the WIB calendar, not UTC', async () => {
    // 00:30 WIB on the 28th is still the 27th in UTC.
    await send('GOPAY', GOPAY_KOPI, new Date(`${TODAY}T00:30:00+07:00`).getTime()).expect(200);
    expect((await spends())[0].occurredOn).toEqual(new Date(`${TODAY}T00:00:00Z`));
  });

  it.each([
    ['GoPay first', ['GOPAY', 'JAGO']],
    ['Jago first', ['JAGO', 'GOPAY']],
  ])('turns the two notifications of one payment into one spend: %s', async (_name, order) => {
    for (const [index, source] of order.entries()) {
      await send(source, source === 'GOPAY' ? GOPAY_KOPI : JAGO_GOPAY, ago(30 - index)).expect(200);
    }

    const rows = await spends();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ merchant: 'Kopi Tuku', paymentMethod: 'QRIS' });
    expect(await list('review')).toHaveLength(0);
    expect((await list('history'))[0].messages).toHaveLength(2);
  });

  it('still records once when both arrive at the same moment', async () => {
    for (let round = 0; round < 8; round += 1) {
      await harness.prisma.paymentNotification.deleteMany();
      await harness.prisma.transaction.deleteMany();
      const responses = await Promise.all([
        send('JAGO', 'Uang keluar\nRp35.000 ke Kopi Tuku'),
        send('GOPAY', GOPAY_KOPI),
      ]);
      expect(responses.map((response) => response.status)).toEqual([200, 200]);
      expect(await spends()).toHaveLength(1);
    }
  });

  it('keeps two GoPay payments of the same amount apart, but not one sent twice', async () => {
    await send('GOPAY', GOPAY_KOPI, ago(10)).expect(200);
    const again = await send('GOPAY', GOPAY_KOPI, ago(10)).expect(200);
    expect(again.body.status).toBe('DUPLICATE');
    await send('GOPAY', GOPAY_KOPI, ago(8)).expect(200);
    expect(await spends()).toHaveLength(2);
  });

  it('does not overwrite a merchant the user renamed', async () => {
    await send('JAGO', 'Uang keluar\nRp35.000 ke TUKU 123', ago(10)).expect(200);
    const [row] = await spends();
    await authed('patch', `/api/transactions/${row.id}`).send({ merchant: 'Ngopi' }).expect(200);

    await send('GOPAY', GOPAY_KOPI, ago(9)).expect(200);
    expect(await spends()).toEqual([expect.objectContaining({ merchant: 'Ngopi' })]);
  });

  it('holds Jago to GoPay for review, then records it once confirmed, and only once', async () => {
    await send('JAGO', JAGO_GOPAY).expect(200);
    expect(await spends()).toHaveLength(0);

    const [item] = await list('review');
    expect(item).toMatchObject({ reason: 'JAGO_TO_GOPAY', amount: 35_000, occurredOn: TODAY });

    const confirm = () =>
      authed('post', `/api/payment-notifications/${item.id}/confirm`).send({
        occurredOn: TODAY,
        amount: 35_000,
        merchant: 'Warung',
      });
    const taps = await Promise.all([confirm(), confirm()]);
    expect(taps.map((tap) => tap.status).sort()).toEqual([201, 409]);
    expect(await spends()).toHaveLength(1);
    expect(await list('review')).toHaveLength(0);
  });

  it('stays in review when the confirmation is refused', async () => {
    await send('JAGO', JAGO_GOPAY).expect(200);
    const [item] = await list('review');
    await authed('post', `/api/payment-notifications/${item.id}/confirm`)
      .send({ occurredOn: '2027-01-01', amount: 35_000 })
      .expect(422);
    expect(await list('review')).toHaveLength(1);
  });

  it('merges both sides of a top up without spending anything', async () => {
    await send('JAGO', 'Uang keluar\nRp50.000 ke GoPay', ago(5)).expect(200);
    await send('GOPAY', 'Top up berhasil\nRp50.000 sudah masuk', ago(4)).expect(200);

    expect(await spends()).toHaveLength(0);
    const review = await list('review');
    expect(review).toHaveLength(1);
    expect(review[0]).toMatchObject({ kind: 'TOP_UP', reason: 'TOP_UP' });

    await authed('post', `/api/payment-notifications/${review[0].id}/dismiss`).expect(204);
    expect(await list('review')).toHaveLength(0);
  });

  it('can split a wrong merge back into review', async () => {
    await send('GOPAY', GOPAY_KOPI, ago(10)).expect(200);
    await send('JAGO', 'Uang keluar\nRp35.000 ke Parkir', ago(9)).expect(200);
    const [entry] = await list('history');

    await authed('post', `/api/payment-notifications/${entry.messages[1].id}/split`).expect(204);
    expect(await list('review')).toEqual([expect.objectContaining({ merchant: 'Parkir' })]);
    expect(await spends()).toHaveLength(1);
  });

  it('keeps promos out of review but lets the user record one anyway', async () => {
    await send('GOPAY', 'Promo\nDiskon Rp10.000').expect(200);
    expect(await list('review')).toHaveLength(0);

    const [item] = await list('history');
    await authed('post', `/api/payment-notifications/${item.id}/confirm`)
      .send({ occurredOn: TODAY, amount: 10_000 })
      .expect(201);
  });

  it('never stores a one-time code', async () => {
    const response = await send('JAGO', 'Kode OTP\n123456 untuk transaksi Rp50.000').expect(200);
    expect(response.body.status).toBe('DISCARDED');
    expect(await harness.prisma.paymentNotification.count()).toBe(0);
  });

  it('takes quotes, line breaks and emoji, and refuses an empty or oversized body', async () => {
    await send('GOPAY', 'Info "penting"\nRp12.000 ke\n"Mie Ayam" 🍜').expect(200);
    expect((await list('review'))[0].messages[0].title).toBe('Info "penting"');
    await send('GOPAY', ' ').expect(422);
    await send('GOPAY', 'x'.repeat(20_000)).expect(413);
    await send('BCA', GOPAY_KOPI).expect(422);
  });

  it("does not show or touch another user's notifications", async () => {
    const other = await harness.prisma.user.create({
      data: { email: 'other@budget-tracker.test', passwordHash: 'x', displayName: 'Other' },
    });
    const row = await harness.prisma.paymentNotification.create({
      data: {
        userId: other.id,
        source: 'GOPAY',
        title: 'x',
        body: 'x',
        postedAt: new Date(ago(5)),
        status: 'NEEDS_REVIEW',
        kind: 'SPEND',
        amount: 1,
      },
    });
    expect(await list('review')).toHaveLength(0);
    await authed('post', `/api/payment-notifications/${row.id}/dismiss`).expect(404);
  });
});
