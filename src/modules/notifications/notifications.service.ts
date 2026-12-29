import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  NotificationKind,
  NotificationSource,
  NotificationStatus,
  PaymentNotification,
  Prisma,
  TransactionKind,
} from '@prisma/client';
import { formatInTimeZone } from 'date-fns-tz';
import { ClockService } from '@/common/clock/clock.service';
import { AppException } from '@/common/errors';
import { normalizeMerchant } from '@/common/utils/merchant';
import { PrismaService } from '@/prisma/prisma.service';
import { CreateTransactionDto } from '@/modules/transactions/dto/create-transaction.dto';
import { TransactionWithRelations } from '@/modules/transactions/transaction.mapper';
import { TransactionsService } from '@/modules/transactions/transactions.service';
import { NotificationView } from './dto/query-notifications.dto';
import { NotificationResponse, toNotificationResponse } from './notification.mapper';
import { PAIR_WINDOW_MS, REDELIVERY_WINDOW_MS, findPartner } from './pairing';
import {
  PAYMENT_TEMPLATES,
  ParsedNotification,
  PaymentTemplates,
  parseNotification,
} from './parser/parse-notification';

const TITLE_MAX = 255;
const BODY_MAX = 2000;
const REVIEW_LIMIT = 200;
const HISTORY_LIMIT = 50;

export interface IngestResult {
  /** DISCARDED: not payment news, nothing kept. DUPLICATE: this exact one is already here. */
  status: NotificationStatus | 'DISCARDED' | 'DUPLICATE';
}

type Tx = Prisma.TransactionClient;

/** What gets recorded or shown, whether it came from one notification or two. */
type Payment = Pick<ParsedNotification, 'kind' | 'amount' | 'merchant' | 'paymentMethod'>;

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: ClockService,
    private readonly transactions: TransactionsService,
    @Inject(PAYMENT_TEMPLATES) private readonly templates: PaymentTemplates,
  ) {}

  async ingest(
    userId: number,
    source: NotificationSource,
    rawText: unknown,
    at?: string,
  ): Promise<IngestResult> {
    const { title, body } = this.readText(rawText);
    const parsed = parseNotification(source, title, body, this.templates);
    if (parsed.verdict === 'DISCARD') return { status: 'DISCARDED' };

    const postedAt = this.readTime(at);

    return this.locked(userId, async (tx) => {
      const nearby = await tx.paymentNotification.findMany({
        where: {
          userId,
          amount: parsed.amount,
          postedAt: {
            gte: new Date(postedAt.getTime() - PAIR_WINDOW_MS),
            lte: new Date(postedAt.getTime() + PAIR_WINDOW_MS),
          },
        },
        include: { merged: { select: { id: true } } },
      });

      const redelivered = nearby.some(
        (row) =>
          row.source === source &&
          row.title === title &&
          row.body === body &&
          Math.abs(row.postedAt.getTime() - postedAt.getTime()) <= REDELIVERY_WINDOW_MS,
      );
      if (redelivered) return { status: 'DUPLICATE' };

      const { verdict, reason, ...payment } = parsed;
      const base = { userId, source, title, body, postedAt, reason, ...payment };

      if (verdict === 'IGNORE') {
        await tx.paymentNotification.create({
          data: { ...base, status: NotificationStatus.IGNORED },
        });
        return { status: NotificationStatus.IGNORED };
      }

      const partner = findPartner(
        { source, postedAt, ...payment },
        nearby.filter(
          (row) =>
            (row.status === NotificationStatus.NEEDS_REVIEW ||
              row.status === NotificationStatus.RECORDED) &&
            row.merged.length === 0 &&
            // Split off by hand: the user already said it stands alone.
            row.reason !== 'SPLIT',
        ),
      );

      if (partner) {
        await tx.paymentNotification.create({
          data: { ...base, status: NotificationStatus.MERGED, mergedIntoId: partner.id },
        });
        await this.absorb(tx, partner, parsed, source);
        return { status: NotificationStatus.MERGED };
      }

      const transactionId =
        verdict === 'PAYMENT' ? await this.record(tx, userId, payment, postedAt) : null;
      const status =
        transactionId === null ? NotificationStatus.NEEDS_REVIEW : NotificationStatus.RECORDED;

      await tx.paymentNotification.create({
        data: {
          ...base,
          status,
          transactionId,
          reason: verdict === 'PAYMENT' && transactionId === null ? 'RECORD_FAILED' : reason,
        },
      });
      return { status };
    });
  }

  async list(userId: number, view: NotificationView): Promise<NotificationResponse[]> {
    const review = view === 'review';
    const rows = await this.prisma.paymentNotification.findMany({
      where: {
        userId,
        status: review
          ? NotificationStatus.NEEDS_REVIEW
          : { in: [NotificationStatus.RECORDED, NotificationStatus.IGNORED] },
      },
      include: { merged: true, transaction: true },
      orderBy: [{ postedAt: 'desc' }, { id: 'desc' }],
      take: review ? REVIEW_LIMIT : HISTORY_LIMIT,
    });

    const categories = await this.lastCategories(
      userId,
      rows.map((row) => row.merchant),
    );
    return rows.map((row) =>
      toNotificationResponse(
        row,
        this.clock.timeZone,
        categories.get(normalizeMerchant(row.merchant) ?? '') ?? null,
      ),
    );
  }

  /** Also accepts an ignored one: the promo filter is a guess, so it has to be undoable. */
  confirm(
    userId: number,
    id: number,
    dto: CreateTransactionDto,
  ): Promise<TransactionWithRelations> {
    return this.locked(userId, async (tx) => {
      await this.findOpen(tx, userId, id, [
        NotificationStatus.NEEDS_REVIEW,
        NotificationStatus.IGNORED,
      ]);
      const transaction = await this.transactions.create(userId, dto, tx);
      await tx.paymentNotification.update({
        where: { id },
        data: {
          status: NotificationStatus.RECORDED,
          reason: null,
          transactionId: transaction.id,
        },
      });
      return transaction;
    });
  }

  dismiss(userId: number, id: number): Promise<void> {
    return this.locked(userId, async (tx) => {
      await this.findOpen(tx, userId, id, [NotificationStatus.NEEDS_REVIEW]);
      await tx.paymentNotification.update({
        where: { id },
        data: { status: NotificationStatus.IGNORED, reason: 'DISMISSED' },
      });
    });
  }

  split(userId: number, id: number): Promise<void> {
    return this.locked(userId, async (tx) => {
      await this.findOpen(tx, userId, id, [NotificationStatus.MERGED]);
      await tx.paymentNotification.update({
        where: { id },
        data: { status: NotificationStatus.NEEDS_REVIEW, reason: 'SPLIT', mergedIntoId: null },
      });
    });
  }

  /** Folds what the second notification knows into the one that arrived first. */
  private async absorb(
    tx: Tx,
    first: PaymentNotification,
    second: ParsedNotification,
    secondSource: NotificationSource,
  ): Promise<void> {
    const payment = combine(first, second, secondSource);

    if (first.status === NotificationStatus.RECORDED) {
      await this.improveMerchant(tx, first, payment.merchant);
      await tx.paymentNotification.update({
        where: { id: first.id },
        data: { merchant: payment.merchant, paymentMethod: payment.paymentMethod },
      });
      return;
    }

    // The first one alone was not enough to go on; the pair may be.
    const certain = second.verdict === 'PAYMENT' && payment.kind === NotificationKind.SPEND;
    const transactionId = certain
      ? await this.record(tx, first.userId, payment, first.postedAt)
      : null;

    await tx.paymentNotification.update({
      where: { id: first.id },
      data: {
        ...payment,
        ...(transactionId !== null
          ? { status: NotificationStatus.RECORDED, reason: null, transactionId }
          : // Paired, "Jago paid GoPay" is explained; what is left to say is what the
            // GoPay side is unsure about.
            { reason: payment.kind === NotificationKind.TOP_UP ? 'TOP_UP' : second.reason }),
      },
    });
  }

  /** Puts GoPay's merchant on the transaction, unless the user has already renamed it. */
  private async improveMerchant(
    tx: Tx,
    first: PaymentNotification,
    merchant: string | null,
  ): Promise<void> {
    if (first.transactionId === null || merchant === null || merchant === first.merchant) return;

    const categories = await this.lastCategories(first.userId, [merchant]);
    const merchantKey = normalizeMerchant(merchant);
    const where = { id: first.transactionId, merchant: first.merchant, deletedAt: null };

    const { count } = await tx.transaction.updateMany({ where, data: { merchant, merchantKey } });
    const categoryId = categories.get(merchantKey ?? '');
    if (count > 0 && categoryId !== undefined) {
      await tx.transaction.updateMany({
        where: { id: first.transactionId, categoryId: null },
        data: { categoryId },
      });
    }
  }

  /** Writes the spend, or returns null when the rules refuse it and a person has to look. */
  private async record(
    tx: Tx,
    userId: number,
    payment: Payment,
    postedAt: Date,
  ): Promise<number | null> {
    const categories = await this.lastCategories(userId, [payment.merchant]);

    try {
      const transaction = await this.transactions.create(
        userId,
        {
          kind: TransactionKind.SPEND,
          occurredOn: formatInTimeZone(postedAt, this.clock.timeZone, 'yyyy-MM-dd'),
          amount: payment.amount,
          merchant: payment.merchant ?? undefined,
          paymentMethod: payment.paymentMethod ?? undefined,
          categoryId: categories.get(normalizeMerchant(payment.merchant) ?? ''),
        },
        tx,
      );
      return transaction.id;
    } catch (error) {
      // Raised before anything is written, e.g. the default wallet is a savings one.
      if (!(error instanceof AppException)) throw error;
      this.logger.warn(`notification left for review: ${error.message}`);
      return null;
    }
  }

  /** The category last used at each merchant, by merchant key. Archived ones do not count. */
  private async lastCategories(
    userId: number,
    merchants: readonly (string | null)[],
  ): Promise<Map<string, number>> {
    const keys = [...new Set(merchants.map(normalizeMerchant))].filter((key) => key !== null);
    const found = await Promise.all(
      keys.map((merchantKey) =>
        this.prisma.transaction.findFirst({
          where: {
            userId,
            merchantKey,
            kind: TransactionKind.SPEND,
            deletedAt: null,
            category: { isArchived: false },
          },
          orderBy: [{ occurredOn: 'desc' }, { id: 'desc' }],
          select: { merchantKey: true, categoryId: true },
        }),
      ),
    );

    return new Map(
      found.flatMap((row) =>
        row?.merchantKey && row.categoryId !== null
          ? [[row.merchantKey, row.categoryId] as const]
          : [],
      ),
    );
  }

  private async findOpen(
    tx: Tx,
    userId: number,
    id: number,
    allowed: readonly NotificationStatus[],
  ): Promise<PaymentNotification> {
    const row = await tx.paymentNotification.findFirst({ where: { id, userId } });
    if (!row) throw AppException.notFound(`notification ${id} not found`);
    if (!allowed.includes(row.status)) {
      throw AppException.conflict(`notification ${id} is already ${row.status}`);
    }
    return row;
  }

  /**
   * Runs `work` with every other notification write of this user held off.
   *
   * GoPay and Jago notify within the same second. Unserialised, each would look for the
   * other, find nothing, and the payment would be recorded twice. READ COMMITTED so that
   * whoever waited sees what the one before it wrote.
   */
  private locked<T>(userId: number, work: (tx: Tx) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
        return work(tx);
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }

  /** First line is the title, the rest is the text. */
  private readText(raw: unknown): { title: string; body: string } {
    if (typeof raw !== 'string' || raw.trim() === '') {
      throw AppException.validation('send the notification as a text/plain body', [
        { field: 'body', constraint: 'text' },
      ]);
    }

    const [title, ...rest] = raw.trim().split(/\r?\n/);
    return {
      title: title.trim().slice(0, TITLE_MAX),
      body: rest.join('\n').trim().slice(0, BODY_MAX),
    };
  }

  /**
   * Falls back to now for anything unusable: a macro with a mistyped variable should cost
   * a few seconds of accuracy, not the payment. A phone clock running ahead is capped too,
   * since a transaction may not be in the future.
   */
  private readTime(at: string | undefined): Date {
    const now = this.clock.now();
    if (!at || !/^\d{10}(\d{3})?$/.test(at)) return now;

    const time = Number(at) * (at.length === 10 ? 1000 : 1);
    return time > now.getTime() ? now : new Date(time);
  }
}

/** GoPay knows the shop; Jago mostly knows it paid GoPay. So GoPay's details win. */
function combine(
  first: PaymentNotification,
  second: ParsedNotification,
  secondSource: NotificationSource,
): Payment {
  const [gopay, jago] =
    secondSource === NotificationSource.GOPAY ? [second, first] : [first, second];
  const topUp = [first.kind, second.kind].includes(NotificationKind.TOP_UP);

  return {
    kind: topUp ? NotificationKind.TOP_UP : first.kind,
    amount: first.amount,
    merchant: gopay.merchant ?? jago.merchant,
    paymentMethod: gopay.paymentMethod ?? jago.paymentMethod,
  };
}
