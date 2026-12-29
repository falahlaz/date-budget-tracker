import { UsersService } from '@/modules/users/users.service';
import { LoginThrottlerGuard } from '@/modules/auth/guards/login-throttler.guard';
import { MAIL_SERVICE, MailMessage } from '@/modules/mail/mail.service';
import { TEST_USER, createHarness, Harness } from './app-harness';

/** Records every email instead of sending it. */
function mailRecorder(enabled = true) {
  const sent: MailMessage[] = [];
  return {
    sent,
    service: { enabled, send: async (message: MailMessage) => void sent.push(message) },
  };
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** The forgot-password work runs after the response; wait for its email to land. */
async function waitForMail(sent: MailMessage[], count: number): Promise<void> {
  for (let attempt = 0; attempt < 100 && sent.length < count; attempt += 1) await sleep(20);
  expect(sent).toHaveLength(count);
}

function tokenFrom(message: MailMessage): string {
  const match = /reset-password\?token=([0-9a-f]+)/.exec(message.text);
  if (!match) throw new Error('no reset link in the email');
  return match[1];
}

describe('Password reset (PRD fondasi B)', () => {
  let harness: Harness;
  const mail = mailRecorder();

  beforeAll(async () => {
    harness = await createHarness({
      today: '2026-12-03',
      configure: (builder) =>
        builder
          .overrideProvider(MAIL_SERVICE)
          .useValue(mail.service)
          // The IP throttle has a test of its own below; here it would only get in the way.
          .overrideGuard(LoginThrottlerGuard)
          .useValue({ canActivate: () => true }),
    });
  });

  afterAll(async () => {
    await harness.close();
  });

  beforeEach(async () => {
    mail.sent.length = 0;
    await harness.prisma.passwordResetToken.deleteMany();
    harness.clock!.advance(2 * 60 * 60 * 1000); // past the per-hour cap of earlier tests
  });

  const forgot = (email: string) =>
    harness.http().post('/api/auth/forgot-password').send({ email });
  const reset = (token: string, newPassword: string) =>
    harness.http().post('/api/auth/reset-password').send({ token, newPassword });
  const login = (password: string) =>
    harness.http().post('/api/auth/login').send({ email: TEST_USER.email, password });

  // R1
  it('answers the same for a known and an unknown address, and mails only the known one', async () => {
    const known = await forgot(TEST_USER.email).expect(200);
    const unknown = await forgot('nobody@example.test').expect(200);

    expect(unknown.body).toEqual(known.body);
    await waitForMail(mail.sent, 1);
    await sleep(100);
    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0].to).toBe(TEST_USER.email);
    expect(mail.sent[0].text).toContain('http://localhost:3000/reset-password?token=');
  });

  it('stores only the hash of the token', async () => {
    await forgot(TEST_USER.email).expect(200);
    await waitForMail(mail.sent, 1);
    const token = tokenFrom(mail.sent[0]);

    const rows = await harness.prisma.passwordResetToken.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0].tokenHash).not.toBe(token);
    expect(rows[0].tokenHash).toMatch(/^[0-9a-f]{64}$/);
  });

  // R2
  it('sets the new password, and signs every device out', async () => {
    const before = await login(TEST_USER.password).expect(200);
    const oldCookie = before.get('Set-Cookie')!;

    await forgot(TEST_USER.email).expect(200);
    await waitForMail(mail.sent, 1);
    await reset(tokenFrom(mail.sent[0]), 'brand-new-password').expect(204);

    await login('brand-new-password').expect(200);
    await login(TEST_USER.password).expect(401);
    await harness.http().post('/api/auth/refresh').set('Cookie', oldCookie).expect(401);

    // Put the fixture password back for the tests that follow.
    await harness.prisma.user.update({
      where: { id: harness.userId },
      data: { passwordHash: await harness.app.get(UsersService).hashPassword(TEST_USER.password) },
    });
  });

  // R3
  it('refuses a used, an expired, a superseded and a made-up token, all alike', async () => {
    const invalid = { field: 'token', constraint: 'invalid' };

    await forgot(TEST_USER.email).expect(200);
    await waitForMail(mail.sent, 1);
    const used = tokenFrom(mail.sent[0]);
    await reset(used, 'another-password-1').expect(204);
    expect((await reset(used, 'another-password-2').expect(422)).body.details).toEqual([invalid]);

    harness.clock!.advance(2 * 60 * 60 * 1000);
    await forgot(TEST_USER.email).expect(200);
    await waitForMail(mail.sent, 2);
    const expiring = tokenFrom(mail.sent[1]);
    harness.clock!.advance(61 * 60 * 1000);
    expect((await reset(expiring, 'another-password-3').expect(422)).body.details).toEqual([
      invalid,
    ]);

    await forgot(TEST_USER.email).expect(200);
    await waitForMail(mail.sent, 3);
    await forgot(TEST_USER.email).expect(200);
    await waitForMail(mail.sent, 4);
    const superseded = tokenFrom(mail.sent[2]);
    expect((await reset(superseded, 'another-password-4').expect(422)).body.details).toEqual([
      invalid,
    ]);
    await reset(tokenFrom(mail.sent[3]), 'another-password-5').expect(204);

    expect((await reset('f'.repeat(64), 'another-password-6').expect(422)).body.details).toEqual([
      invalid,
    ]);
    expect((await reset('short', 'another-password-7').expect(422)).body.details).toEqual([
      invalid,
    ]);
  });

  it('refuses a new password shorter than 8 characters', async () => {
    await forgot(TEST_USER.email).expect(200);
    await waitForMail(mail.sent, 1);
    await reset(tokenFrom(mail.sent[0]), 'short').expect(422);
  });

  // R4
  it('sends at most three reset emails an hour, and still answers 200', async () => {
    for (let index = 0; index < 4; index += 1) await forgot(TEST_USER.email).expect(200);

    await waitForMail(mail.sent, 3);
    await sleep(150);
    expect(mail.sent).toHaveLength(3);
  });
});

describe('Password reset, switched off (MAIL_DRIVER=disabled)', () => {
  let harness: Harness;

  beforeAll(async () => {
    harness = await createHarness({
      login: false,
      configure: (builder) =>
        builder.overrideProvider(MAIL_SERVICE).useValue(mailRecorder(false).service),
    });
  });

  afterAll(async () => {
    await harness.close();
  });

  it('says so in /auth/config and refuses both endpoints', async () => {
    const config = await harness.http().get('/api/auth/config').expect(200);
    expect(config.body.passwordResetEnabled).toBe(false);

    await harness
      .http()
      .post('/api/auth/forgot-password')
      .send({ email: TEST_USER.email })
      .expect(403);
    await harness
      .http()
      .post('/api/auth/reset-password')
      .send({ token: 'f'.repeat(64), newPassword: 'whatever-123' })
      .expect(403);
  });
});

describe('Password reset rate limit', () => {
  let harness: Harness;

  beforeAll(async () => {
    harness = await createHarness({
      login: false,
      configure: (builder) =>
        builder.overrideProvider(MAIL_SERVICE).useValue(mailRecorder().service),
    });
  });

  afterAll(async () => {
    await harness.close();
  });

  it('shares the login throttle: the sixth request from one IP gets 429', async () => {
    for (let index = 0; index < 5; index += 1) {
      await harness
        .http()
        .post('/api/auth/forgot-password')
        .send({ email: 'nobody@example.test' })
        .expect(200);
    }

    await harness
      .http()
      .post('/api/auth/forgot-password')
      .send({ email: 'nobody@example.test' })
      .expect(429);
  });
});
