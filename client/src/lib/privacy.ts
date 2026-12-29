import { useSyncExternalStore } from 'react';

/**
 * Hide-amounts mode: every rupiah figure on screen becomes `Rp •••••`, the way a banking
 * app hides a balance when the phone is out in public.
 *
 * It is one value for the whole app, so it lives in a module-level store (same shape as
 * theme.ts). The formatters in format.ts read it directly, which is what makes the mask
 * reach every amount without each of the screens having to know about it; App subscribes
 * at the root so a toggle re-renders the whole tree with the new value.
 */
const STORAGE_KEY = 'budget-tracker-hide-amounts';

function readStored(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    // Storage denied (private mode): start visible, the toggle still works for the session.
    return false;
  }
}

let hidden: boolean | null = null;
const listeners = new Set<() => void>();

export function amountsHidden(): boolean {
  if (hidden === null) hidden = readStored();
  return hidden;
}

export function setAmountsHidden(next: boolean): void {
  hidden = next;
  try {
    if (next) localStorage.setItem(STORAGE_KEY, '1');
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Only persistence is lost; the current session still honours the choice.
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useHideAmounts(): { hidden: boolean; toggle: () => void } {
  const value = useSyncExternalStore(subscribe, amountsHidden, () => false);
  return { hidden: value, toggle: () => setAmountsHidden(!value) };
}
