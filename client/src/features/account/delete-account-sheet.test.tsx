import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '@/types/api';
import { DeleteAccountSheet } from './data-account-section';

const forgetSession = vi.fn();
let currentUser: AuthUser;

vi.mock('@/features/auth/auth-context', () => ({
  useAuth: () => ({ user: currentUser, forgetSession }),
}));

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function LoginProbe() {
  const state = useLocation().state as { notice?: string } | null;
  return <p>login: {state?.notice}</p>;
}

function renderSheet(user: Partial<AuthUser> = {}) {
  currentUser = {
    id: 1,
    email: 'rani@example.test',
    displayName: 'Rani',
    plan: 'FREE',
    premiumUntil: null,
    ...user,
  };
  const client = new QueryClient();
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/settings']}>
        <Routes>
          <Route path="/settings" element={<DeleteAccountSheet onClose={() => undefined} />} />
          <Route path="/login" element={<LoginProbe />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return client;
}

const finalButton = () =>
  screen.getByRole<HTMLButtonElement>('button', { name: 'Hapus akun selamanya' });

function fillIn(password: string, word: string) {
  fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: password } });
  fireEvent.change(screen.getByLabelText(/Ketik HAPUS/), { target: { value: word } });
}

afterEach(() => {
  vi.unstubAllGlobals();
  forgetSession.mockReset();
  window.localStorage.clear();
});

describe('DeleteAccountSheet', () => {
  it('arms the final button only with a password and the exact word', () => {
    renderSheet();
    expect(finalButton().disabled).toBe(true);

    fillIn('secret-123', 'hapus');
    expect(finalButton().disabled).toBe(true);

    fillIn('secret-123', 'HAPUS');
    expect(finalButton().disabled).toBe(false);
  });

  it('warns that remaining Premium is lost, only for a Premium user', () => {
    renderSheet({ plan: 'PREMIUM', premiumUntil: '2027-03-01T16:59:59.000Z' });
    expect(screen.getByText(/sisa Premium kamu/)).toBeTruthy();
  });

  it('leaves Premium out of the warning for a free user', () => {
    renderSheet();
    expect(screen.queryByText(/sisa Premium kamu/)).toBeNull();
  });

  it('says a wrong password plainly, and keeps the session', async () => {
    const fetchMock = vi.fn(async () =>
      json({ error: 'INVALID_PASSWORD', message: 'password is incorrect' }, 401),
    );
    vi.stubGlobal('fetch', fetchMock);
    renderSheet();

    fillIn('wrong', 'HAPUS');
    fireEvent.click(finalButton());

    expect(await screen.findByText('Password salah.')).toBeTruthy();
    expect(forgetSession).not.toHaveBeenCalled();
    // No refresh-and-retry: a typo is not an expired token.
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('on success clears the cache, the app storage and the session, then shows login', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);
    window.localStorage.setItem('budget-tracker.activeWalletId', '3');
    window.localStorage.setItem('someone-else', 'keep');
    const client = renderSheet();
    client.setQueryData(['anything'], 1);

    fillIn('secret-123', 'HAPUS');
    fireEvent.click(finalButton());

    expect(await screen.findByText(/Akun kamu sudah dihapus/)).toBeTruthy();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/account');
    expect(init?.method).toBe('DELETE');
    expect(JSON.parse(String(init?.body))).toEqual({ password: 'secret-123', confirmation: 'HAPUS' });
    expect(forgetSession).toHaveBeenCalled();
    expect(client.getQueryData(['anything'])).toBeUndefined();
    expect(window.localStorage.getItem('budget-tracker.activeWalletId')).toBeNull();
    expect(window.localStorage.getItem('someone-else')).toBe('keep');
  });
});
