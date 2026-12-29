import { passwordResetEmail } from './password-reset';

describe('passwordResetEmail (PRD fondasi B.5)', () => {
  const link = 'https://tanggaltua.example/reset-password?token=abc123';

  it('carries the link, the expiry and the "ignore this" line in both parts', () => {
    const mail = passwordResetEmail({ to: 'a@b.test', displayName: 'Rani', link });

    expect(mail.subject).toBe('Reset password Tanggal Tua');
    expect(mail.to).toBe('a@b.test');
    for (const body of [mail.text, mail.html]) {
      expect(body).toContain(link);
      expect(body).toContain('60 menit');
      expect(body).toMatch(/abaikan email ini/);
    }
  });

  it('escapes the display name in the HTML part', () => {
    const mail = passwordResetEmail({ to: 'a@b.test', displayName: '<b>Rani</b>', link });

    expect(mail.html).toContain('&lt;b&gt;Rani&lt;/b&gt;');
    expect(mail.html).not.toContain('<b>Rani</b>');
  });

  it('loads nothing remote: no images, no tracking pixel', () => {
    const mail = passwordResetEmail({ to: 'a@b.test', displayName: 'Rani', link });
    expect(mail.html).not.toMatch(/<img/i);
  });
});
