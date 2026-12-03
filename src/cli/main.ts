import { NestFactory } from '@nestjs/core';
import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';
import { ClockService } from '@/common/clock/clock.service';
import { planOf } from '@/modules/entitlements/plan';
import { PremiumChange, PremiumGrantsService } from '@/modules/entitlements/premium-grants.service';
import { planRecolour } from '@/modules/categories/recolour';
import { UsersService } from '@/modules/users/users.service';
import { PrismaService } from '@/prisma/prisma.service';
import { CliModule } from './cli.module';

const USAGE = `Tanggal Tua CLI

Usage:
  npm run cli -- user:create --email=<email> --password=<password> --name=<name>
  npm run cli -- categories:recolour [--email=<email>] [--dry-run]
  npm run cli -- user:premium --email=<email> [--days=<n> | --until=<YYYY-MM-DD> | --lifetime | --revoke] [--note=<text>]

Commands:
  user:create          Create a user with the seven default categories (PRD 7.4)
  categories:recolour  Move categories still wearing the pre-revamp palette onto the
                       current one. Colours picked by hand in Settings are left alone.
                       Idempotent; --dry-run prints the plan without writing.
  user:premium         Show, grant, extend or revoke Premium by hand (until a payment
                       gateway exists). --days extends from the current end if it is
                       still running; --until means the end of that day in APP_TZ.
                       With no option, prints the status and every past change.
`;

/** Parses `--key=value` and `--key value` pairs out of argv. */
function parseFlags(argv: string[]): Record<string, string> {
  const flags: Record<string, string> = {};

  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (!token.startsWith('--')) continue;

    const [key, inlineValue] = token.slice(2).split(/=(.*)/s);
    if (inlineValue !== undefined) {
      flags[key] = inlineValue;
    } else if (argv[index + 1] && !argv[index + 1].startsWith('--')) {
      flags[key] = argv[index + 1];
      index += 1;
    } else {
      flags[key] = 'true';
    }
  }

  return flags;
}

function require_(flags: Record<string, string>, name: string): string {
  const value = flags[name];
  if (!value || value === 'true') {
    throw new Error(`--${name} is required`);
  }
  return value;
}

/** At most one of --days, --until, --lifetime, --revoke; none means "just show". */
function premiumChangeFrom(flags: Record<string, string>, timeZone: string): PremiumChange | null {
  const given = ['days', 'until', 'lifetime', 'revoke'].filter((name) => flags[name] !== undefined);

  if (given.length > 1) {
    throw new Error(
      `use only one of --days, --until, --lifetime, --revoke (got ${given.join(', ')})`,
    );
  }

  switch (given[0]) {
    case 'days': {
      const days = Number(flags.days);
      if (!Number.isInteger(days) || days < 1)
        throw new Error('--days must be a whole number >= 1');
      return { kind: 'extend', days };
    }
    case 'until': {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(flags.until)) throw new Error('--until must be YYYY-MM-DD');
      return { kind: 'until', until: fromZonedTime(`${flags.until}T23:59:59`, timeZone) };
    }
    case 'lifetime':
      return { kind: 'lifetime' };
    case 'revoke':
      return { kind: 'revoke' };
    default:
      return null;
  }
}

function describeUntil(until: Date | null, clock: ClockService): string {
  if (!until) return 'FREE';
  const when = `${formatInTimeZone(until, clock.timeZone, 'yyyy-MM-dd HH:mm:ss')} (${clock.timeZone})`;
  return planOf(until, clock.now()) === 'PREMIUM'
    ? `PREMIUM until ${when}`
    : `FREE (expired ${when})`;
}

async function run(): Promise<void> {
  const [command, ...rest] = process.argv.slice(2);

  if (!command || command === 'help' || command === '--help') {
    process.stdout.write(USAGE);
    return;
  }

  const context = await NestFactory.createApplicationContext(CliModule, {
    logger: ['error', 'warn'],
  });

  try {
    switch (command) {
      case 'user:create': {
        const flags = parseFlags(rest);
        const users = context.get(UsersService);

        const user = await users.createUser({
          email: require_(flags, 'email'),
          password: require_(flags, 'password'),
          displayName: require_(flags, 'name'),
        });

        // stdout, not a Logger: the context is created with the 'log' level switched off,
        // and a CLI's result belongs on stdout where it can be piped, not in framework noise.
        process.stdout.write(`Created user #${user.id} <${user.email}> with default categories\n`);
        break;
      }

      case 'categories:recolour': {
        const flags = parseFlags(rest);
        const prisma = context.get(PrismaService);
        const dryRun = flags['dry-run'] === 'true';

        // Archived categories are included on purpose: un-archiving one later must not
        // bring a colour from the old palette back with it.
        const categories = await prisma.category.findMany({
          where: flags.email ? { user: { email: flags.email } } : {},
          select: { id: true, name: true, color: true },
          orderBy: { id: 'asc' },
        });

        const plan = planRecolour(categories);

        if (plan.length === 0) {
          process.stdout.write(
            `Nothing to do: ${categories.length} categories, none on the old palette\n`,
          );
          break;
        }

        for (const change of plan) {
          process.stdout.write(`  ${change.name} ${change.from} -> ${change.to}\n`);
        }

        if (dryRun) {
          process.stdout.write(`\n${plan.length} would change (dry run, nothing written)\n`);
          break;
        }

        // One transaction: a half-applied palette is worse than the old one, because it
        // leaves two categories that used to differ wearing colours from different sets.
        await prisma.$transaction(
          plan.map((change) =>
            prisma.category.update({ where: { id: change.id }, data: { color: change.to } }),
          ),
        );

        process.stdout.write(`\n${plan.length} categories recoloured\n`);
        break;
      }

      case 'user:premium': {
        const flags = parseFlags(rest);
        const email = require_(flags, 'email');
        const grants = context.get(PremiumGrantsService);
        const clock = context.get(ClockService);
        const change = premiumChangeFrom(flags, clock.timeZone);

        if (change) {
          const result = await grants.change(email, change, 'MANUAL', flags.note);
          process.stdout.write(
            `${result.email}: ${describeUntil(result.previousUntil, clock)} -> ${describeUntil(result.newUntil, clock)}\n`,
          );
          break;
        }

        const prisma = context.get(PrismaService);
        const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
        if (!user) throw new Error(`no user with email ${email}`);

        process.stdout.write(`${user.email}: ${describeUntil(user.premiumUntil, clock)}\n`);
        const history = await grants.history(user.id);
        for (const grant of history) {
          process.stdout.write(
            `  ${formatInTimeZone(grant.createdAt, clock.timeZone, 'yyyy-MM-dd HH:mm')}  ${grant.source.padEnd(7)}  ` +
              `${describeUntil(grant.previousUntil, clock)} -> ${describeUntil(grant.newUntil, clock)}` +
              `${grant.note ? `  (${grant.note})` : ''}\n`,
          );
        }
        if (history.length === 0) process.stdout.write('  no Premium history\n');
        break;
      }

      default:
        process.stderr.write(`Unknown command: ${command}\n\n${USAGE}`);
        process.exitCode = 1;
    }
  } finally {
    await context.close();
  }
}

run().catch((error: Error) => {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
});
