import { PaymentNotification, Transaction } from '@prisma/client';
import { formatInTimeZone } from 'date-fns-tz';

export type NotificationWithRelations = PaymentNotification & {
  merged: PaymentNotification[];
  transaction: Transaction | null;
};

export interface NotificationResponse {
  id: number;
  source: string;
  status: string;
  reason: string | null;
  kind: string;
  amount: number;
  merchant: string | null;
  paymentMethod: string | null;
  postedAt: string;
  /** The calendar date it happened on, in the app's timezone */
  occurredOn: string;
  /** The category last used at this merchant, to prefill the form */
  suggestedCategoryId: number | null;
  /** Null when nothing was recorded, or what was recorded has since been deleted */
  transactionId: number | null;
  /** Original text of this notification and of any merged into it, oldest first */
  messages: { id: number; source: string; title: string; body: string; postedAt: string }[];
}

export function toNotificationResponse(
  row: NotificationWithRelations,
  timeZone: string,
  suggestedCategoryId: number | null,
): NotificationResponse {
  return {
    id: row.id,
    source: row.source,
    status: row.status,
    reason: row.reason,
    kind: row.kind,
    amount: row.amount,
    merchant: row.merchant,
    paymentMethod: row.paymentMethod,
    postedAt: row.postedAt.toISOString(),
    occurredOn: formatInTimeZone(row.postedAt, timeZone, 'yyyy-MM-dd'),
    suggestedCategoryId,
    transactionId: row.transaction?.deletedAt === null ? row.transaction.id : null,
    messages: [row, ...row.merged]
      .sort((a, b) => a.postedAt.getTime() - b.postedAt.getTime())
      .map(({ id, source, title, body, postedAt }) => ({
        id,
        source,
        title,
        body,
        postedAt: postedAt.toISOString(),
      })),
  };
}
