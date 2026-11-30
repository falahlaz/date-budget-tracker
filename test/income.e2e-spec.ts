import { createHarness, defaultWalletId, firstCategoryId, Harness } from './app-harness';

/** Pinned so Fixture B's September 2026 dates stay in the past (PRD 6.9). */
const FIXED_TODAY = '2026-12-01';

/** Fixture B's spending (PRD v1.1 5.2). */
const FIXTURE_B = [
  { occurredOn: '2026-09-02', amount: 150_000 },
  { occurredOn: '2026-09-05', amount: 250_000 },
  { occurredOn: '2026-09-08', amount: 150_000 },
  { occurredOn: '2026-09-12', amount: 250_000 },
  { occurredOn: '2026-09-15', amount: 200_000 },
  { occurredOn: '2026-09-19', amount: 400_000 },
  { occurredOn: '2026-09-22', amount: 100_000 },
  { occurredOn: '2026-09-26', amount: 500_000 },
  { occurredOn: '2026-09-29', amount: 120_000 },
];

describe('Income in the date-budget wallet', () => {
  let harness: Harness;
  let dateWalletId: number;
  let categoryId: number;

  beforeAll(async () => {
    harness = await createHarness({ today: FIXED_TODAY });
    dateWalletId = await defaultWalletId(harness);
    categoryId = await firstCategoryId(harness);
  });

  afterAll(async () => {
    await harness.close();
  });

  beforeEach(async () => {
    await harness.prisma.repaymentAllocation.deleteMany();
    await harness.prisma.transaction.deleteMany();
    await harness.prisma.savingsGoal.deleteMany();
    await harness.prisma.monthlyBudget.deleteMany();
    await harness.prisma.wallet.deleteMany({ where: { isDefault: false } });
    await harness.prisma.category.deleteMany({ where: { walletType: 'SAVINGS' } });

    await authed('put', `/api/wallets/${dateWalletId}/budgets/2026-09`)
      .send({ amount: 2_200_000 })
      .expect(200);

    for (const spend of FIXTURE_B) {
      await authed('post', '/api/transactions')
        .send({ ...spend, categoryId })
        .expect(201);
    }
  });

  const authed = (method: 'get' | 'post' | 'put' | 'patch' | 'delete', path: string) =>
    harness.http()[method](path).set('Authorization', harness.auth);

  const income = (body: Record<string, unknown> = {}) =>
    authed('post', '/api/transactions').send({
      kind: 'INCOME',
      amount: 150_000,
      occurredOn: '2026-09-03',
      merchant: 'Cashback',
      ...body,
    });

  const monthReport = () => authed('get', `/api/wallets/${dateWalletId}/reports/month/2026-09`);

  it('records an incoming row in the date wallet', async () => {
    const created = await income().expect(201);

    expect(created.body.kind).toBe('INCOME');
    expect(created.body.direction).toBe('IN');
    expect(created.body.walletId).toBe(dateWalletId);
    expect(created.body.category).toBeNull();
  });

  it('makes the week it lands in richer, and carries into carryOut', async () => {
    const before = await monthReport().expect(200);
    await income().expect(201);
    const after = await monthReport().expect(200);

    expect(after.body.weeks[0].weekendBudget).toBe(before.body.weeks[0].weekendBudget + 150_000);
    expect(after.body.weeks[1].weekendBudget).toBe(before.body.weeks[1].weekendBudget + 150_000);
    expect(after.body.carryOut).toBe(before.body.carryOut + 150_000);
  });

  it('is not spending: totals and breakdowns stay unchanged', async () => {
    const before = await monthReport().expect(200);
    await income().expect(201);
    const after = await monthReport().expect(200);

    expect(after.body.totalSpent).toBe(before.body.totalSpent);
    expect(after.body.byCategory).toEqual(before.body.byCategory);
    expect(after.body.byPaymentMethod).toEqual(before.body.byPaymentMethod);
  });

  it('reports income apart from the spend sum in the history list', async () => {
    await income().expect(201);

    const list = await authed(
      'get',
      `/api/transactions?walletId=${dateWalletId}&period=2026-09`,
    ).expect(200);

    expect(list.body.sumAmount).toBe(FIXTURE_B.reduce((sum, row) => sum + row.amount, 0));
    expect(list.body.incomeAmount).toBe(150_000);
  });

  it('keeps income sources out of the place suggestions', async () => {
    await income({ merchant: 'Kembalian Adik' }).expect(201);

    const suggestions = await authed('get', '/api/transactions/merchants?q=kembalian').expect(200);
    expect(suggestions.body.items).toEqual([]);
  });

  it('refuses a category on income', async () => {
    await income({ categoryId }).expect(422);
  });

  it('can be edited and deleted on the regular endpoint, and the numbers follow', async () => {
    const before = await monthReport().expect(200);
    const created = await income().expect(201);

    await authed('patch', `/api/transactions/${created.body.id}`)
      .send({ amount: 50_000 })
      .expect(200);
    const edited = await monthReport().expect(200);
    expect(edited.body.carryOut).toBe(before.body.carryOut + 50_000);

    await authed('delete', `/api/transactions/${created.body.id}`).expect(204);
    const deleted = await monthReport().expect(200);
    expect(deleted.body.carryOut).toBe(before.body.carryOut);
  });

  it('is refused in a savings wallet, which has DEPOSIT for this', async () => {
    const savings = await authed('post', '/api/wallets')
      .send({ name: 'Tabungan', type: 'SAVINGS' })
      .expect(201);

    await income({ walletId: savings.body.id }).expect(422);
  });
});
