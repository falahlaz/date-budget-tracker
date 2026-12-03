import { PremiumGrantsService } from '@/modules/entitlements/premium-grants.service';
import { TEST_USER, createHarness, Harness } from './app-harness';

/** PRD fondasi A: the plan, the CLI's write path, and the usage endpoint. */
describe('Premium plan & entitlements (PRD fondasi A)', () => {
  let harness: Harness;

  beforeAll(async () => {
    harness = await createHarness({ today: '2026-12-03' });
  });

  afterAll(async () => {
    await harness.close();
  });

  const me = () => harness.http().get('/api/auth/me').set('Authorization', harness.auth);

  // F1
  it('starts FREE, and becomes PREMIUM through the grant service with an audit row', async () => {
    expect((await me().expect(200)).body).toMatchObject({ plan: 'FREE', premiumUntil: null });

    const grants = harness.app.get(PremiumGrantsService);
    const result = await grants.change(
      TEST_USER.email,
      { kind: 'extend', days: 30 },
      'MANUAL',
      'tester',
    );

    const body = (await me().expect(200)).body;
    expect(body.plan).toBe('PREMIUM');
    expect(body.premiumUntil).toBe(result.newUntil!.toISOString());
    expect(new Date(body.premiumUntil).getTime() - harness.clock!.now().getTime()).toBe(
      30 * 86_400_000,
    );

    const rows = await harness.prisma.premiumGrant.findMany({ where: { userId: harness.userId } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ source: 'MANUAL', previousUntil: null, note: 'tester' });
  });

  it('carries the plan in the login response too', async () => {
    const login = await harness
      .http()
      .post('/api/auth/login')
      .send({ email: TEST_USER.email, password: TEST_USER.password })
      .expect(200);

    expect(login.body.user).toMatchObject({ email: TEST_USER.email, plan: 'PREMIUM' });
    expect(login.body.user.passwordHash).toBeUndefined();
  });

  // F2
  it('falls back to FREE by itself once premium_until passes -- no job, no write', async () => {
    harness.clock!.advance(31 * 86_400_000);
    expect((await me().expect(200)).body.plan).toBe('FREE');
    harness.clock!.setToday('2026-12-03');
  });

  it('reports this month usage for every metered feature', async () => {
    await harness.prisma.premiumGrant.deleteMany();
    await harness.prisma.user.update({
      where: { id: harness.userId },
      data: { premiumUntil: null },
    });

    const response = await harness
      .http()
      .get('/api/account/usage')
      .set('Authorization', harness.auth)
      .expect(200);

    expect(response.body).toEqual({
      period: '2026-12',
      resetsOn: '2027-01-01',
      features: { receipt_scan: { used: 0, limit: 10 } },
    });
  });

  it('requires a token for the usage endpoint', async () => {
    await harness.http().get('/api/account/usage').expect(401);
  });
});
