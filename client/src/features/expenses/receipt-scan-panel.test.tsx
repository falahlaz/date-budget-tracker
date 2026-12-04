import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ScanResult } from '@/types/api';
import { ReceiptScanPanel } from './receipt-scan-panel';

const SCANNED: ScanResult = {
  provider: 'JAGO',
  amount: 35_520,
  occurredOn: '2026-09-11',
  merchant: 'Google One',
  paymentMethod: null,
  reference: '625403677390',
  rawText: '',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const usageWith = (used: number, limit: number | null) => ({
  period: '2026-12',
  resetsOn: '2027-01-01',
  features: { receipt_scan: { used, limit } },
});

/**
 * Answers each endpoint the panel talks to: the quota line asks /account/usage, the
 * paywall asks /auth/config, and the scan itself goes to /transactions/scan.
 */
function stubServer(routes: { usage?: unknown; scan?: () => Response }) {
  const fetchMock = vi.fn(async (url: string) => {
    if (url === '/api/account/usage') return json(routes.usage ?? usageWith(0, 10));
    if (url === '/api/auth/config') return json({ registrationEnabled: true, passwordResetEnabled: true, premiumContactUrl: null });
    if (url === '/api/transactions/scan' && routes.scan) return routes.scan();
    return json({ error: 'NOT_FOUND' }, 404);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function renderPanel(onScanned = vi.fn()) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <MemoryRouter>
      <QueryClientProvider client={client}>
        <ReceiptScanPanel onScanned={onScanned} />
      </QueryClientProvider>
    </MemoryRouter>,
  );
  fireEvent.click(screen.getByRole('button', { name: /isi dari bukti bayar/i }));
  return onScanned;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('ReceiptScanPanel', () => {
  it('will not open the file picker until a provider is chosen', () => {
    stubServer({});
    renderPanel();

    const picker = () => screen.getByRole<HTMLButtonElement>('button', { name: /^pilih (bukti|gambar)/i });
    expect(picker().disabled).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Jago' }));

    expect(picker().disabled).toBe(false);
    expect(picker().textContent).toBe('Pilih gambar');
  });

  it('sends the chosen provider with the image and hands back the result', async () => {
    const fetchMock = stubServer({ scan: () => json(SCANNED) });

    const onScanned = renderPanel();
    fireEvent.click(screen.getByRole('button', { name: 'Jago' }));

    const file = new File([new Uint8Array([0x89, 0x50])], 'jago.png', { type: 'image/png' });
    fireEvent.change(screen.getByLabelText('Gambar bukti bayar'), { target: { files: [file] } });

    await waitFor(() => expect(onScanned).toHaveBeenCalledWith(SCANNED));

    const scanCall = fetchMock.mock.calls.find(([url]) => url === '/api/transactions/scan');
    expect(scanCall).toBeDefined();
    const [, init] = scanCall as unknown as [string, RequestInit & { headers: Record<string, string> }];
    const body = init.body as FormData;
    expect(body.get('provider')).toBe('JAGO');
    expect(body.get('file')).toBeInstanceOf(File);
    // Multipart: the browser has to set the boundary itself.
    expect(init.headers['Content-Type']).toBeUndefined();
  });

  it('shows how many scans are left this month for a free account', async () => {
    stubServer({ usage: usageWith(3, 10) });
    renderPanel();

    expect(await screen.findByText('Sisa scan bulan ini: 7 dari 10')).toBeTruthy();
  });

  it('shows no count for Premium, where there is no limit', async () => {
    const fetchMock = stubServer({ usage: usageWith(40, null) });
    renderPanel();

    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([url]) => url === '/api/account/usage')).toBe(true),
    );
    expect(screen.queryByText(/sisa scan/i)).toBeNull();
  });

  it('turns the picker into the paywall once the quota is used up', async () => {
    stubServer({ usage: usageWith(10, 10) });
    renderPanel();

    const exhausted = await screen.findByRole('button', { name: 'Kuota scan bulan ini habis' });
    expect(screen.getByText(/masih bisa mencatat manual.*1 Januari/i)).toBeTruthy();

    fireEvent.click(exhausted);
    expect(await screen.findByRole('dialog', { name: 'Scan struk tanpa batas' })).toBeTruthy();
  });

  it('opens the paywall, not an error toast, when the server answers 402', async () => {
    stubServer({
      scan: () =>
        json(
          {
            statusCode: 402,
            error: 'PREMIUM_REQUIRED',
            message: 'quota used up',
            details: [
              { field: 'feature', constraint: 'receipt_scan' },
              { field: 'reason', constraint: 'QUOTA_EXCEEDED' },
            ],
          },
          402,
        ),
    });
    const onScanned = renderPanel();
    fireEvent.click(screen.getByRole('button', { name: 'Jago' }));

    const file = new File([new Uint8Array([0x89, 0x50])], 'jago.png', { type: 'image/png' });
    fireEvent.change(screen.getByLabelText('Gambar bukti bayar'), { target: { files: [file] } });

    expect(await screen.findByRole('dialog', { name: 'Scan struk tanpa batas' })).toBeTruthy();
    expect(onScanned).not.toHaveBeenCalled();
  });
});
