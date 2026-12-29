import { NotificationKind, NotificationSource } from '@prisma/client';

/** How far apart the GoPay and Jago notifications of one payment may be. A first guess. */
export const PAIR_WINDOW_MS = 5 * 60_000;

/** The same text from the same app this close together is one notification sent twice. */
export const REDELIVERY_WINDOW_MS = 15_000;

export interface Pairable {
  source: NotificationSource;
  kind: NotificationKind;
  amount: number;
  postedAt: Date;
}

/**
 * Picks the notification that `incoming` is the other half of, or null.
 *
 * Only ever across apps: two GoPay notifications for the same amount are two coffees.
 * Candidates must not have a partner yet, so one payment never absorbs a third.
 */
export function findPartner<T extends Pairable>(
  incoming: Pairable,
  candidates: readonly T[],
): T | null {
  const distance = (candidate: T) =>
    Math.abs(candidate.postedAt.getTime() - incoming.postedAt.getTime());

  return (
    candidates
      .filter(
        (candidate) =>
          candidate.source !== incoming.source &&
          candidate.amount === incoming.amount &&
          kindsCompatible(candidate.kind, incoming.kind) &&
          distance(candidate) <= PAIR_WINDOW_MS,
      )
      .sort((a, b) => distance(a) - distance(b))[0] ?? null
  );
}

/** Money in and money out are never the same event, except as two views of a top up. */
function kindsCompatible(a: NotificationKind, b: NotificationKind): boolean {
  return a === b || a === NotificationKind.TOP_UP || b === NotificationKind.TOP_UP;
}
