import { OcrService } from '@/modules/scan/ocr.service';
import { createHarness, Harness } from './app-harness';

/**
 * PRD fondasi D: the monthly receipt-scan quota. OCR is stubbed -- what is under test is
 * the counting, not the reading, and real OCR would make eleven scans take minutes.
 */
describe('Receipt scan quota (PRD fondasi D)', () => {
  let harness: Harness;
  const recognize = jest.fn<Promise<string>, [Buffer, string]>();

  const READABLE = 'Rincian Transaksi\nGoogle One\n-Rp35.520\n11 September 2026';
  const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  const MINUTE = 60_000;
  let tests = 0;

  beforeAll(async () => {
    harness = await createHarness({
      today: '2026-12-03',
      configure: (builder) => builder.overrideProvider(OcrService).useValue({ recognize }),
    });
  });

  afterAll(async () => {
    await harness.close();
  });

  beforeEach(async () => {
    recognize.mockReset();
    recognize.mockResolvedValue(READABLE);
    await harness.prisma.usageCounter.deleteMany();
    await harness.prisma.user.update({
      where: { id: harness.userId },
      data: { premiumUntil: null },
    });
    // Every test starts in a fresh rate-limit window: the clock only ever moves forward
    // within the day, a few minutes per test.
    tests += 1;
    harness.clock!.setToday('2026-12-03');
    harness.clock!.advance(tests * 5 * MINUTE);
  });

  const scan = () =>
    harness
      .http()
      .post('/api/transactions/scan')
      .set('Authorization', harness.auth)
      .field('provider', 'JAGO')
      .attach('file', PNG, 'a.png');

  const usedThisMonth = async (period = '2026-12') =>
    (
      await harness.prisma.usageCounter.findUnique({
        where: {
          userId_feature_period: { userId: harness.userId, feature: 'receipt_scan', period },
        },
      })
    )?.used ?? 0;

  // Q1
  it('lets a free account scan ten times a month and refuses the eleventh with 402', async () => {
    for (let index = 1; index <= 10; index += 1) {
      const response = await scan().expect(200);
      expect(response.body.quota).toEqual({ used: index, limit: 10, resetsOn: '2027-01-01' });
    }

    harness.clock!.advance(MINUTE + 1); // past the per-minute limit, so only the quota speaks

    const refused = await scan().expect(402);
    expect(refused.body).toMatchObject({
      statusCode: 402,
      error: 'PREMIUM_REQUIRED',
      details: [
        { field: 'feature', constraint: 'receipt_scan' },
        { field: 'reason', constraint: 'QUOTA_EXCEEDED' },
      ],
    });
    expect(await usedThisMonth()).toBe(10);
    expect(recognize).toHaveBeenCalledTimes(10); // the refused scan never reached OCR
  });

  // Q2
  it('does not charge a scan that fails', async () => {
    recognize.mockResolvedValue('nothing that looks like an amount');

    await scan().expect(422);
    await scan().expect(422);

    expect(await usedThisMonth()).toBe(0);
  });

  // Q3
  it('starts every calendar month at zero', async () => {
    await harness.prisma.usageCounter.create({
      data: { userId: harness.userId, feature: 'receipt_scan', period: '2026-12', used: 10 },
    });
    await scan().expect(402);

    harness.clock!.setToday('2027-01-01');

    const response = await scan().expect(200);
    expect(response.body.quota).toEqual({ used: 1, limit: 10, resetsOn: '2027-02-01' });
    expect(await usedThisMonth('2026-12')).toBe(10);
  });

  // Q4
  it('does not limit Premium, but still counts', async () => {
    await harness.prisma.user.update({
      where: { id: harness.userId },
      data: { premiumUntil: new Date('2027-12-31T00:00:00Z') },
    });
    await harness.prisma.usageCounter.create({
      data: { userId: harness.userId, feature: 'receipt_scan', period: '2026-12', used: 25 },
    });

    const response = await scan().expect(200);
    expect(response.body.quota).toEqual({ used: 26, limit: null, resetsOn: '2027-01-01' });
  });

  // Q5
  it('lets exactly one of two concurrent scans take the last unit', async () => {
    await harness.prisma.usageCounter.create({
      data: { userId: harness.userId, feature: 'receipt_scan', period: '2026-12', used: 9 },
    });

    const statuses = (await Promise.all([scan(), scan(), scan()])).map((r) => r.status).sort();

    expect(statuses).toEqual([200, 402, 402]);
    expect(await usedThisMonth()).toBe(10);
  });

  // Q6
  it('answers 429 past ten scans a minute, even for Premium', async () => {
    await harness.prisma.user.update({
      where: { id: harness.userId },
      data: { premiumUntil: new Date('2027-12-31T00:00:00Z') },
    });

    for (let index = 0; index < 10; index += 1) await scan().expect(200);

    const blocked = await scan().expect(429);
    expect(blocked.body.error).toBe('TOO_MANY_REQUESTS');
    expect(await usedThisMonth()).toBe(10);
  });

  it('shows the same count through /api/account/usage', async () => {
    await scan().expect(200);
    await scan().expect(200);

    const usage = await harness
      .http()
      .get('/api/account/usage')
      .set('Authorization', harness.auth)
      .expect(200);

    expect(usage.body.features.receipt_scan).toEqual({ used: 2, limit: 10 });
  });
});
