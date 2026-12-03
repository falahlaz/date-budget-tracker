import { AuthService } from '@/modules/auth/auth.service';
import { createHarness, Harness } from './app-harness';

/**
 * Self-service sign-up. Its own file so its requests draw on a fresh login throttle, which
 * register shares.
 */
describe('Registration', () => {
  let harness: Harness;
  const NEW_USER = {
    email: 'New.User@Example.test',
    password: 'a-long-password',
    displayName: 'Nadia',
  };

  beforeAll(async () => {
    harness = await createHarness({ login: false });
  });

  afterAll(async () => {
    await harness.close();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  /** Pins the flag either way, so the suite does not depend on the local .env. */
  function setSignUps(open: boolean): void {
    jest.spyOn(harness.app.get(AuthService), 'registrationEnabled', 'get').mockReturnValue(open);
  }
  const openSignUps = () => setSignUps(true);

  it('reports through /auth/config whether sign-up is open', async () => {
    setSignUps(false);
    const response = await harness.http().get('/api/auth/config').expect(200);
    expect(response.body).toEqual({
      registrationEnabled: false,
      passwordResetEnabled: true,
      premiumContactUrl: null,
    });
  });

  it('refuses to register while ALLOW_REGISTRATION is off', async () => {
    setSignUps(false);
    await harness.http().post('/api/auth/register').send(NEW_USER).expect(403);
    expect(await harness.prisma.user.count({ where: { email: 'new.user@example.test' } })).toBe(0);
  });

  it('creates a seeded account and signs it in when sign-up is open', async () => {
    openSignUps();

    const response = await harness.http().post('/api/auth/register').send(NEW_USER).expect(201);

    expect(typeof response.body.accessToken).toBe('string');
    expect(response.body.user).toMatchObject({
      email: 'new.user@example.test',
      displayName: 'Nadia',
    });
    expect(response.get('Set-Cookie')?.some((value) => value.startsWith('refresh_token='))).toBe(
      true,
    );

    const userId = response.body.user.id as number;
    expect(await harness.prisma.wallet.count({ where: { userId, isDefault: true } })).toBe(1);
    expect(await harness.prisma.category.count({ where: { userId } })).toBeGreaterThan(0);

    await harness
      .http()
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${response.body.accessToken}`)
      .expect(200);
  });

  it('answers 409 for an email that is already taken, whatever its case', async () => {
    openSignUps();
    await harness
      .http()
      .post('/api/auth/register')
      .send({ ...NEW_USER, email: 'NEW.USER@example.test' })
      .expect(409);
  });

  it('rejects a password shorter than 8 characters as a validation error', async () => {
    openSignUps();
    await harness
      .http()
      .post('/api/auth/register')
      .send({ ...NEW_USER, email: 'other@example.test', password: 'short' })
      .expect(422);
  });
});
