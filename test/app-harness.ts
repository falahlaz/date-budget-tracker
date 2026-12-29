import { INestApplication } from '@nestjs/common';
import { Test, TestingModuleBuilder } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { AppModule } from '@/app.module';
import { AllExceptionsFilter } from '@/common/filters/all-exceptions.filter';
import { buildValidationPipe } from '@/common/pipes/validation.pipe';
import { PrismaService } from '@/prisma/prisma.service';
import { UsersService } from '@/modules/users/users.service';
import { ClockService } from '@/common/clock/clock.service';

export interface Harness {
  app: INestApplication;
  prisma: PrismaService;
  /** Authorization header value for the seeded user. */
  auth: string;
  userId: number;
  http: () => request.Agent;
  /** The pinned clock, when the harness was created with `today`. */
  clock?: FixedClock;
  close: () => Promise<void>;
}

/**
 * A ClockService pinned to one date.
 *
 * The PRD's fixtures are tied to the calendar shape of a specific month -- Fixture B only
 * splits into five week segments because of how September 2026 falls -- so those dates
 * cannot drift with the wall clock. But they are also rejected outright once they sit in
 * the future (PRD 6.9). Pinning the clock is the only way to have both: the fixture keeps
 * its calendar, and the future-date rule stays switched on rather than being worked around.
 */
export class FixedClock {
  private current: Date;

  constructor(today: string) {
    this.current = FixedClock.noonOf(today);
  }

  private static noonOf(today: string): Date {
    return new Date(`${today}T12:00:00+07:00`);
  }

  get timeZone(): string {
    return 'Asia/Jakarta';
  }

  now(): Date {
    return new Date(this.current);
  }

  today(): string {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(this.current);
  }

  currentPeriod(): string {
    return this.today().slice(0, 7);
  }

  /** Moves the pinned clock to noon WIB on another day, for tests that cross a boundary. */
  setToday(today: string): void {
    this.current = FixedClock.noonOf(today);
  }

  /** Moves the pinned clock forward, for expiry tests that need minutes rather than days. */
  advance(milliseconds: number): void {
    this.current = new Date(this.current.getTime() + milliseconds);
  }
}

export const TEST_USER = {
  email: 'e2e@budget-tracker.test',
  password: 'e2e-password-123',
  displayName: 'E2E',
};

/**
 * Boots the real application against the real database.
 *
 * Deliberately not a mocked stack: the behaviours under test here -- soft deletes leaving
 * reports, carry-over invalidation across months, ownership checks on file streams -- only
 * mean anything against actual SQL.
 */
export async function createHarness(
  options: {
    login?: boolean;
    today?: string;
    /** Last chance to override providers -- OCR, mail -- before the module compiles. */
    configure?: (builder: TestingModuleBuilder) => void;
  } = {},
): Promise<Harness> {
  const builder = Test.createTestingModule({ imports: [AppModule] });

  const clock = options.today ? new FixedClock(options.today) : undefined;

  if (clock) {
    builder.overrideProvider(ClockService).useValue(clock);
  }

  options.configure?.(builder);

  const moduleRef = await builder.compile();

  const app = moduleRef.createNestApplication();
  app.use(cookieParser());
  app.setGlobalPrefix('api');
  app.useGlobalPipes(buildValidationPipe());
  app.useGlobalFilters(new AllExceptionsFilter());
  await app.init();

  const prisma = app.get(PrismaService);
  await resetDatabase(prisma);

  const users = app.get(UsersService);
  const user = await users.createUser(TEST_USER);

  let auth = '';
  if (options.login !== false) {
    const response = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: TEST_USER.email, password: TEST_USER.password })
      .expect(200);

    auth = `Bearer ${response.body.accessToken}`;
  }

  return {
    app,
    prisma,
    auth,
    userId: user.id,
    http: () => request(app.getHttpServer()),
    clock,
    close: async () => {
      await resetDatabase(prisma);
      await app.close();
    },
  };
}

/**
 * Wipes every table in dependency order.
 *
 * The order is the foreign keys read backwards, and two of them bite: allocations point at
 * transactions with ON DELETE RESTRICT, so they have to go first, and transactions point at
 * wallets, so wallets cannot go before them.
 */
export async function resetDatabase(prisma: PrismaService): Promise<void> {
  await prisma.paymentNotification.deleteMany();
  await prisma.deviceToken.deleteMany();
  await prisma.loanRepayment.deleteMany();
  await prisma.loan.deleteMany();
  await prisma.billPayment.deleteMany();
  await prisma.bill.deleteMany();
  await prisma.repaymentAllocation.deleteMany();
  await prisma.receipt.deleteMany();
  await prisma.transaction.deleteMany();
  await prisma.savingsGoal.deleteMany();
  await prisma.monthlyBudget.deleteMany();
  await prisma.wallet.deleteMany();
  await prisma.category.deleteMany();
  await prisma.refreshToken.deleteMany();
  await prisma.passwordResetToken.deleteMany();
  await prisma.usageCounter.deleteMany();
  await prisma.premiumGrant.deleteMany();
  await prisma.user.deleteMany();
}

/** The wallet every seeded user gets (PRD v2 section 4.2). */
export async function defaultWalletId(harness: Harness): Promise<number> {
  const wallet = await harness.prisma.wallet.findFirst({
    where: { userId: harness.userId, isDefault: true },
  });

  if (!wallet) throw new Error('the seeded user has no default wallet');
  return wallet.id;
}

export async function firstCategoryId(harness: Harness): Promise<number> {
  const category = await harness.prisma.category.findFirst({
    where: { userId: harness.userId },
    orderBy: { sortOrder: 'asc' },
  });

  if (!category) throw new Error('seed categories are missing');
  return category.id;
}

/**
 * Yesterday in Asia/Jakarta.
 *
 * Tests use a past date rather than a fixed one so they never trip the future-date rule
 * (PRD 6.9) as the calendar rolls forward.
 */
export function yesterdayWib(): string {
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());

  const [year, month, day] = today.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day - 1)).toISOString().slice(0, 10);
}

export function todayWib(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export function tomorrowWib(): string {
  const [year, month, day] = todayWib().split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10);
}
