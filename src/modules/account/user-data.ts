import { Prisma } from '@prisma/client';

/**
 * Every table that holds a user's rows, in the order they have to be deleted (PRD fondasi
 * C.1 #6) -- the foreign keys read backwards, the same order as `resetDatabase` in the e2e
 * harness. Two of them bite: repayment allocations point at transactions with ON DELETE
 * RESTRICT, so they go before transactions, and transactions point at wallets.
 *
 * `exportAs: null` marks security plumbing that is not the user's data (C.1 #3).
 * A new model with a `userId` column must be added here; a test fails until it is.
 */
export const USER_TABLES = [
  {
    model: 'PaymentNotification',
    delegate: 'paymentNotification',
    exportAs: 'paymentNotifications',
  },
  { model: 'LoanRepayment', delegate: 'loanRepayment', exportAs: 'loanRepayments' },
  { model: 'Loan', delegate: 'loan', exportAs: 'loans' },
  { model: 'BillPayment', delegate: 'billPayment', exportAs: 'billPayments' },
  { model: 'Bill', delegate: 'bill', exportAs: 'bills' },
  {
    model: 'RepaymentAllocation',
    delegate: 'repaymentAllocation',
    exportAs: 'repaymentAllocations',
  },
  { model: 'Receipt', delegate: 'receipt', exportAs: 'receipts' },
  { model: 'Transaction', delegate: 'transaction', exportAs: 'transactions' },
  { model: 'SavingsGoal', delegate: 'savingsGoal', exportAs: 'savingsGoals' },
  { model: 'MonthlyBudget', delegate: 'monthlyBudget', exportAs: 'monthlyBudgets' },
  { model: 'Wallet', delegate: 'wallet', exportAs: 'wallets' },
  { model: 'Category', delegate: 'category', exportAs: 'categories' },
  { model: 'PremiumGrant', delegate: 'premiumGrant', exportAs: 'premiumGrants' },
  { model: 'RefreshToken', delegate: 'refreshToken', exportAs: null },
  { model: 'PasswordResetToken', delegate: 'passwordResetToken', exportAs: null },
  { model: 'DeviceToken', delegate: 'deviceToken', exportAs: null },
  { model: 'UsageCounter', delegate: 'usageCounter', exportAs: null },
] as const;

export type UserTable = (typeof USER_TABLES)[number];
export type ExportKey = NonNullable<UserTable['exportAs']>;

/** The order the export file lists its tables in: parents before children, as a reader expects. */
export const EXPORT_ORDER: ExportKey[] = [
  'wallets',
  'categories',
  'monthlyBudgets',
  'transactions',
  'savingsGoals',
  'repaymentAllocations',
  'bills',
  'billPayments',
  'loans',
  'loanRepayments',
  'receipts',
  'paymentNotifications',
  'premiumGrants',
];

/**
 * Columns left out of the export besides `userId` (which is the same on every row).
 * Receipt storage keys are server paths, not data: the file itself is not exported.
 */
export const OMITTED_COLUMNS: Partial<Record<UserTable['model'], string[]>> = {
  Receipt: ['storageKey', 'thumbKey'],
};

/** Columns stored as SQL DATE, which the API -- and so the export -- writes as YYYY-MM-DD. */
export const DATE_ONLY_COLUMNS: ReadonlyMap<string, ReadonlySet<string>> = new Map(
  Prisma.dmmf.datamodel.models.map((model) => [
    model.name,
    new Set(
      model.fields
        .filter((field) => (field.nativeType as unknown as [string] | null)?.[0] === 'Date')
        .map((field) => field.name),
    ),
  ]),
);
