import { api } from '@/lib/api';

/** The typed word that arms "Hapus akun" (PRD fondasi C.1 #4). */
export const DELETE_CONFIRMATION = 'HAPUS';

/** Every localStorage key this app writes starts with this. */
const APP_STORAGE_PREFIX = 'budget-tracker';

export function exportFileName(today: string): string {
  return `tanggal-tua_ekspor_${today}.json`;
}

/** Fetches the export with the bearer token, then hands it to the browser as a download. */
export async function downloadAccountExport(today: string): Promise<void> {
  const blob = await api.download('/account/export');
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = exportFileName(today);
  document.body.append(link);
  link.click();
  link.remove();
  // Give the browser a moment to start the download before the URL goes away.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Forgets everything this device remembered for the app: active wallet, theme, privacy. */
export function clearAppStorage(): void {
  try {
    const keys = Object.keys(window.localStorage).filter((key) =>
      key.startsWith(APP_STORAGE_PREFIX),
    );
    for (const key of keys) window.localStorage.removeItem(key);
  } catch {
    // Storage blocked (private mode): there is nothing to clear.
  }
}

export function deleteAccount(password: string): Promise<void> {
  return api.delete<void>('/account', { password, confirmation: DELETE_CONFIRMATION });
}
