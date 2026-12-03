import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ForgotPasswordPage, ResetPasswordPage } from './password-reset-pages';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function stubServer(routes: Record<string, () => Response>, resetEnabled = true) {
  const fetchMock = vi.fn(async (url: string, _init?: RequestInit) => {
    if (url === '/api/auth/config') {
      return json({
        registrationEnabled: false,
        passwordResetEnabled: resetEnabled,
        premiumContactUrl: null,
      });
    }
    return routes[url]?.() ?? json({ error: 'NOT_FOUND' }, 404);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function LoginProbe() {
  const state = useLocation().state as { notice?: string } | null;
  return <p>login: {state?.notice}</p>;
}

function renderAt(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/login" element={<LoginProbe />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

describe('ForgotPasswordPage', () => {
  it('shows the neutral message and holds the resend button for a minute', async () => {
    const fetchMock = stubServer({
      '/api/auth/forgot-password': () => json({ message: 'ok' }),
    });
    renderAt('/forgot-password');

    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'rani@example.test' } });
    fireEvent.click(screen.getByRole('button', { name: 'Kirim link reset' }));

    expect(await screen.findByText(/Kalau rani@example.test terdaftar/)).toBeTruthy();
    expect(screen.getByText(/folder spam/)).toBeTruthy();
    expect((screen.getByRole('button', { name: /Kirim lagi \(60 dtk\)/ }) as HTMLButtonElement).disabled).toBe(true);
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/forgot-password', expect.anything());
  });

  it('says reset is off when the server has no email set up', async () => {
    stubServer({}, false);
    renderAt('/forgot-password');

    expect(await screen.findByText(/belum aktif di server ini/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Kirim link reset' })).toBeNull();
  });
});

describe('ResetPasswordPage', () => {
  const token = 'a'.repeat(64);

  it('takes the token out of the address bar', () => {
    window.history.replaceState(null, '', `/reset-password?token=${token}`);
    stubServer({});
    renderAt('/reset-password');

    expect(window.location.search).toBe('');
  });

  it('checks the confirmation before asking the server', async () => {
    window.history.replaceState(null, '', `/reset-password?token=${token}`);
    const fetchMock = stubServer({});
    renderAt('/reset-password');

    fireEvent.change(screen.getByLabelText(/^Password baru/), {
      target: { value: 'new-password-1' },
    });
    fireEvent.change(screen.getByLabelText('Ulangi password baru'), {
      target: { value: 'new-password-2' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Simpan password baru' }));

    expect(await screen.findByText('Konfirmasi password belum sama.')).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalledWith('/api/auth/reset-password', expect.anything());
  });

  it('sends the token with the new password, then goes to login with a notice', async () => {
    window.history.replaceState(null, '', `/reset-password?token=${token}`);
    const fetchMock = stubServer({
      '/api/auth/reset-password': () => new Response(null, { status: 204 }),
    });
    renderAt('/reset-password');

    fireEvent.change(screen.getByLabelText(/^Password baru/), {
      target: { value: 'new-password-1' },
    });
    fireEvent.change(screen.getByLabelText('Ulangi password baru'), {
      target: { value: 'new-password-1' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Simpan password baru' }));

    expect(await screen.findByText(/Password baru sudah aktif/)).toBeTruthy();
    const call = fetchMock.mock.calls.find(([url]) => url === '/api/auth/reset-password');
    expect(JSON.parse(String(call![1]!.body))).toEqual({ token, newPassword: 'new-password-1' });
  });

  it('offers a new link when the token is dead', async () => {
    window.history.replaceState(null, '', `/reset-password?token=${token}`);
    stubServer({
      '/api/auth/reset-password': () =>
        json(
          {
            error: 'VALIDATION_FAILED',
            message: 'invalid',
            details: [{ field: 'token', constraint: 'invalid' }],
          },
          422,
        ),
    });
    renderAt('/reset-password');

    fireEvent.change(screen.getByLabelText(/^Password baru/), {
      target: { value: 'new-password-1' },
    });
    fireEvent.change(screen.getByLabelText('Ulangi password baru'), {
      target: { value: 'new-password-1' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Simpan password baru' }));

    expect(await screen.findByText(/Link ini sudah tidak berlaku/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Minta link baru' })).toBeTruthy();
  });

  it('says the link is dead straight away when there is no token at all', () => {
    stubServer({});
    renderAt('/reset-password');
    expect(screen.getByText(/Link ini sudah tidak berlaku/)).toBeTruthy();
  });
});
