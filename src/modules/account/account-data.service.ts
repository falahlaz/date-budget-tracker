import { Inject, Injectable, Logger } from '@nestjs/common';
import { ClockService } from '@/common/clock/clock.service';
import { AppException } from '@/common/errors/app.exception';
import { PrismaService } from '@/prisma/prisma.service';
import { STORAGE_SERVICE, StorageService } from '@/modules/receipts/storage/storage.service';
import { UsersService } from '@/modules/users/users.service';
import {
  DATE_ONLY_COLUMNS,
  EXPORT_ORDER,
  ExportKey,
  OMITTED_COLUMNS,
  USER_TABLES,
  UserTable,
} from './user-data';

export const EXPORT_FORMAT = 'tanggal-tua-export';
export const EXPORT_VERSION = 1;

type Row = Record<string, unknown>;

/** The two calls this service makes on every user table, typed loosely enough to loop over. */
interface TableDelegate {
  findMany(args: { where: { userId: number }; orderBy: { id: 'asc' } }): Promise<Row[]>;
  deleteMany(args: { where: { userId: number } }): Promise<{ count: number }>;
}

type DelegateHost = Record<UserTable['delegate'], unknown>;

const delegateOf = (host: DelegateHost, table: UserTable) => host[table.delegate] as TableDelegate;

export interface AccountExport {
  format: typeof EXPORT_FORMAT;
  version: typeof EXPORT_VERSION;
  exportedAt: string;
  timeZone: string;
  user: { email: string; displayName: string; createdAt: string; premiumUntil: string | null };
  [table: string]: unknown;
}

/** Export and deletion of everything one user owns (PRD fondasi C). */
@Injectable()
export class AccountDataService {
  private readonly logger = new Logger(AccountDataService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly clock: ClockService,
    @Inject(STORAGE_SERVICE) private readonly storage: StorageService,
  ) {}

  /** Every row of every table the user owns, soft-deleted ones included (C.1 #2). */
  async export(userId: number): Promise<AccountExport> {
    const user = await this.users.findById(userId);
    if (!user) throw AppException.unauthorized('account not found');

    const tables = {} as Record<ExportKey, Row[]>;
    for (const table of USER_TABLES) {
      if (!table.exportAs) continue;
      const rows = await delegateOf(this.prisma, table).findMany({
        where: { userId },
        orderBy: { id: 'asc' },
      });
      tables[table.exportAs] = rows.map((row) => exportRow(table.model, row));
    }

    return {
      format: EXPORT_FORMAT,
      version: EXPORT_VERSION,
      exportedAt: this.clock.now().toISOString(),
      timeZone: this.clock.timeZone,
      user: {
        email: user.email,
        displayName: user.displayName,
        createdAt: user.createdAt.toISOString(),
        premiumUntil: user.premiumUntil?.toISOString() ?? null,
      },
      ...Object.fromEntries(EXPORT_ORDER.map((key) => [key, tables[key]])),
    };
  }

  /**
   * Deletes the account for good (C.1 #4-#7): password and the typed word checked first,
   * then every row in one transaction, then the receipt files once that has committed.
   */
  async deleteAccount(userId: number, password: string): Promise<void> {
    const user = await this.users.findById(userId);
    if (!user || !(await this.users.verifyPassword(user.passwordHash, password))) {
      throw AppException.invalidPassword('password is incorrect');
    }

    const files = await this.prisma.receipt.findMany({
      where: { userId },
      select: { storageKey: true, thumbKey: true },
    });

    await this.prisma.$transaction(async (tx) => {
      for (const table of USER_TABLES) {
        await delegateOf(tx, table).deleteMany({ where: { userId } });
      }
      await tx.user.delete({ where: { id: userId } });
    });

    this.logger.log(`account #${userId} deleted with ${files.length} receipt(s)`);

    const keys = files.flatMap((file) =>
      file.thumbKey ? [file.storageKey, file.thumbKey] : [file.storageKey],
    );
    for (const key of keys) {
      try {
        await this.storage.delete(key);
      } catch (error) {
        // The account is already gone; an orphaned file is a clean-up job, not a rollback.
        this.logger.warn(`could not delete receipt file ${key}: ${(error as Error).message}`);
      }
    }
  }
}

function exportRow(model: string, row: Row): Row {
  const omitted = new Set(['userId', ...(OMITTED_COLUMNS[model as UserTable['model']] ?? [])]);
  const dateOnly = DATE_ONLY_COLUMNS.get(model);
  const out: Row = {};

  for (const [key, value] of Object.entries(row)) {
    if (omitted.has(key)) continue;
    out[key] =
      value instanceof Date && dateOnly?.has(key) ? value.toISOString().slice(0, 10) : value;
  }
  return out;
}
