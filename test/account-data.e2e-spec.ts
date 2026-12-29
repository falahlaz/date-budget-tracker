import { Prisma } from '@prisma/client';
import { USER_TABLES } from '@/modules/account/user-data';
import { STORAGE_SERVICE, StorageService } from '@/modules/receipts/storage/storage.service';
import { UsersService } from '@/modules/users/users.service';
import { createHarness, Harness, TEST_USER } from './app-harness';

const OTHER = {
  email: 'other@budget-tracker.test',
  password: 'other-password-123',
  displayName: 'B',
};

/**
 * Gives `userId` one row in every user table, including a withdrawal that is partly paid
 * back (the RESTRICT foreign key) and a receipt with both files on disk.
 */
async function fillEveryTable(harness: Harness, userId: number, storage: StorageService) {
  const prisma = harness.prisma;
  const tag = `u${userId}`;
  const wallet = await prisma.wallet.findFirstOrThrow({ where: { userId } });
  const category = await prisma.category.findFirstOrThrow({ where: { userId } });
  const savings = await prisma.wallet.create({
    data: { userId, name: `Tabungan ${tag}`, type: 'SAVINGS' },
  });
  const occurredOn = new Date('2026-11-20T00:00:00Z');

  const txn = (
    walletId: number,
    amount: number,
    extra: Partial<Prisma.TransactionUncheckedCreateInput> = {},
  ) => prisma.transaction.create({ data: { userId, walletId, occurredOn, amount, ...extra } });

  await prisma.monthlyBudget.create({
    data: { userId, walletId: wallet.id, period: '2026-11', amount: 1_000_000 },
  });
  const spend = await txn(wallet.id, 25_000, { categoryId: category.id });
  await txn(wallet.id, 5_000, { deletedAt: new Date() });

  const deposit = await txn(savings.id, 100_000, { kind: 'DEPOSIT' });
  const withdrawal = await txn(savings.id, 40_000, { kind: 'WITHDRAW' });
  await prisma.repaymentAllocation.create({
    data: {
      userId,
      depositTransactionId: deposit.id,
      withdrawalTransactionId: withdrawal.id,
      amount: 10_000,
    },
  });
  await prisma.savingsGoal.create({
    data: {
      userId,
      walletId: savings.id,
      name: 'Liburan',
      targetAmount: 5_000_000,
      startDate: new Date('2026-11-01T00:00:00Z'),
      deadline: new Date('2027-06-30T00:00:00Z'),
      planPerMonth: 600_000,
    },
  });

  const bill = await prisma.bill.create({
    data: {
      userId,
      name: 'Internet',
      amount: 300_000,
      kind: 'RECURRING',
      category: 'UTILITAS',
      dueDay: 10,
      startPeriod: '2026-11',
    },
  });
  await prisma.billPayment.create({
    data: {
      userId,
      billId: bill.id,
      transactionId: (await txn(wallet.id, 300_000)).id,
      period: '2026-11',
    },
  });

  const loan = await prisma.loan.create({
    data: {
      userId,
      borrowerName: 'Budi',
      walletId: wallet.id,
      transactionId: (await txn(wallet.id, 50_000, { kind: 'LOAN_OUT' })).id,
    },
  });
  await prisma.loanRepayment.create({
    data: {
      userId,
      loanId: loan.id,
      transactionId: (await txn(wallet.id, 20_000, { kind: 'LOAN_IN' })).id,
    },
  });

  const storageKey = `receipts/test/${tag}.webp`;
  const thumbKey = `receipts/test/${tag}_thumb.webp`;
  await storage.save(storageKey, Buffer.from('image'), 'image/webp');
  await storage.save(thumbKey, Buffer.from('thumb'), 'image/webp');
  await prisma.receipt.create({
    data: {
      userId,
      transactionId: spend.id,
      storageKey,
      thumbKey,
      mimeType: 'image/webp',
      sizeBytes: 5,
    },
  });

  await prisma.premiumGrant.create({ data: { userId, source: 'MANUAL', note: 'test' } });
  await prisma.refreshToken.create({
    data: {
      userId,
      tokenHash: `${tag}-refresh`.padEnd(64, '0'),
      expiresAt: new Date('2027-01-01'),
    },
  });
  await prisma.passwordResetToken.create({
    data: { userId, tokenHash: `${tag}-reset`.padEnd(64, '0'), expiresAt: new Date('2027-01-01') },
  });
  await prisma.deviceToken.create({
    data: { userId, name: 'HP', tokenHash: `${tag}-device`.padEnd(64, '0') },
  });
  const notification = {
    userId,
    title: 'Bayar',
    body: 'Rp25.000',
    postedAt: occurredOn,
    kind: 'SPEND',
    amount: 25_000,
  } as const;
  const first = await prisma.paymentNotification.create({
    data: { ...notification, source: 'GOPAY', status: 'RECORDED', transactionId: spend.id },
  });
  await prisma.paymentNotification.create({
    data: { ...notification, source: 'JAGO', status: 'MERGED', mergedIntoId: first.id },
  });
  await prisma.usageCounter.create({
    data: { userId, feature: 'receipt_scan', period: '2026-12', used: 3 },
  });

  return { storageKey, thumbKey };
}

async function rowCounts(harness: Harness, userId: number): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  for (const table of USER_TABLES) {
    const delegate = (
      harness.prisma as unknown as Record<string, { count: (args: unknown) => Promise<number> }>
    )[table.delegate];
    counts[table.model] = await delegate.count({ where: { userId } });
  }
  return counts;
}

describe('Account export and deletion (PRD fondasi C)', () => {
  let harness: Harness;
  let storage: StorageService;
  let otherId: number;
  let files: {
    mine: { storageKey: string; thumbKey: string };
    theirs: { storageKey: string; thumbKey: string };
  };

  beforeEach(async () => {
    harness = await createHarness({ today: '2026-12-03' });
    storage = harness.app.get<StorageService>(STORAGE_SERVICE);
    otherId = (await harness.app.get(UsersService).createUser(OTHER)).id;
    files = {
      mine: await fillEveryTable(harness, harness.userId, storage),
      theirs: await fillEveryTable(harness, otherId, storage),
    };
  });

  afterEach(async () => {
    for (const key of [...Object.values(files.mine), ...Object.values(files.theirs)]) {
      await storage.delete(key).catch(() => undefined);
    }
    await harness.close();
  });

  const remove = (body: object, auth = harness.auth) =>
    harness.http().delete('/api/account').set('Authorization', auth).send(body);

  // D1, C.4 #5
  it('exports every table of mine, soft-deleted rows included, and no secrets', async () => {
    const response = await harness
      .http()
      .get('/api/account/export')
      .set('Authorization', harness.auth)
      .expect(200);

    expect(response.headers['content-disposition']).toBe(
      'attachment; filename="tanggal-tua_ekspor_2026-12-03.json"',
    );
    expect(response.headers['cache-control']).toBe('no-store');

    const body = response.body;
    expect(body).toMatchObject({
      format: 'tanggal-tua-export',
      version: 1,
      timeZone: 'Asia/Jakarta',
    });
    expect(body.user).toEqual({
      email: TEST_USER.email,
      displayName: TEST_USER.displayName,
      createdAt: expect.any(String),
      premiumUntil: null,
    });

    for (const table of USER_TABLES) {
      if (table.exportAs) expect(body[table.exportAs].length).toBeGreaterThan(0);
      else expect(body).not.toHaveProperty(table.delegate);
    }
    expect(body.transactions).toHaveLength(7);
    expect(
      body.transactions.some((txn: { deletedAt: string | null }) => txn.deletedAt !== null),
    ).toBe(true);
    expect(body.transactions[0].occurredOn).toBe('2026-11-20');
    expect(body.savingsGoals[0]).toMatchObject({ startDate: '2026-11-01', deadline: '2027-06-30' });
    expect(body.receipts[0]).not.toHaveProperty('storageKey');

    const text = JSON.stringify(body);
    expect(text).not.toMatch(/passwordHash|tokenHash|refresh|usage/i);
    expect(text).not.toContain(OTHER.email);
    expect(
      body.wallets.every((wallet: { name: string }) => !wallet.name.includes(`u${otherId}`)),
    ).toBe(true);
  });

  it('rate-limits the export to five an hour', async () => {
    for (let index = 0; index < 5; index += 1) {
      await harness
        .http()
        .get('/api/account/export')
        .set('Authorization', harness.auth)
        .expect(200);
    }
    await harness.http().get('/api/account/export').set('Authorization', harness.auth).expect(429);
  });

  // D2
  it('refuses a wrong password (401 INVALID_PASSWORD) or a wrong word (422), and keeps everything', async () => {
    const before = await rowCounts(harness, harness.userId);

    const wrongPassword = await remove({ password: 'not-it', confirmation: 'HAPUS' }).expect(401);
    expect(wrongPassword.body.error).toBe('INVALID_PASSWORD');
    await remove({ password: TEST_USER.password, confirmation: 'hapus' }).expect(422);
    await remove({ password: TEST_USER.password }).expect(422);

    expect(await rowCounts(harness, harness.userId)).toEqual(before);
    expect(await harness.prisma.user.count({ where: { id: harness.userId } })).toBe(1);
  });

  // D3: C.4 #1, #2, #3, #6
  it('deletes every row and file of mine, leaves the other user whole, and kills my token', async () => {
    const theirsBefore = await rowCounts(harness, otherId);
    expect(Object.values(theirsBefore).every((count) => count > 0)).toBe(true);

    const response = await remove({ password: TEST_USER.password, confirmation: 'HAPUS' }).expect(
      204,
    );
    expect(response.get('Set-Cookie')?.join(';')).toMatch(/refresh_token=;.*Path=\/api\/auth/);

    const mine = await rowCounts(harness, harness.userId);
    expect(Object.values(mine).every((count) => count === 0)).toBe(true);
    expect(await harness.prisma.user.count({ where: { id: harness.userId } })).toBe(0);
    expect(await rowCounts(harness, otherId)).toEqual(theirsBefore);

    expect(await storage.exists(files.mine.storageKey)).toBe(false);
    expect(await storage.exists(files.mine.thumbKey)).toBe(false);
    expect(await storage.exists(files.theirs.storageKey)).toBe(true);
    expect(await storage.exists(files.theirs.thumbKey)).toBe(true);

    await harness.http().get('/api/auth/me').set('Authorization', harness.auth).expect(401);
  });

  it('still deletes the account when a receipt file is already gone', async () => {
    await storage.delete(files.mine.storageKey);
    await remove({ password: TEST_USER.password, confirmation: 'HAPUS' }).expect(204);
    expect(await harness.prisma.user.count({ where: { id: harness.userId } })).toBe(0);
  });
});

// C.4 #4
describe('USER_TABLES schema guard', () => {
  it('covers every Prisma model that has a userId column', () => {
    const owned = Prisma.dmmf.datamodel.models
      .filter((model) => model.fields.some((field) => field.name === 'userId'))
      .map((model) => model.name)
      .sort();

    expect(USER_TABLES.map((table) => table.model).sort()).toEqual(owned);
  });
});
