import { MailMessage } from '../mail.service';

export const RESET_TOKEN_TTL_MINUTES = 60;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * The reset email (PRD fondasi B.5). Pure: the link is built by the caller from
 * APP_PUBLIC_URL, never from the request. No images, no tracking pixel.
 */
export function passwordResetEmail(input: {
  to: string;
  displayName: string;
  link: string;
}): MailMessage {
  const name = input.displayName.trim() || 'kamu';

  const text = [
    `Halo ${name},`,
    '',
    'Ada permintaan reset password untuk akun Tanggal Tua kamu. Buka link ini untuk bikin password baru:',
    '',
    input.link,
    '',
    `Link ini berlaku ${RESET_TOKEN_TTL_MINUTES} menit dan hanya bisa dipakai sekali.`,
    '',
    'Kalau kamu nggak minta reset, abaikan email ini. Password kamu nggak berubah.',
    '',
    '— Tanggal Tua',
  ].join('\n');

  const html = `<!doctype html>
<html lang="id">
  <body style="margin:0;padding:24px;background:#f6f6fb;font-family:-apple-system,'Segoe UI',Roboto,sans-serif;color:#1d1d35">
    <div style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:16px;padding:28px">
      <p style="margin:0 0 16px;font-size:16px">Halo ${escapeHtml(name)},</p>
      <p style="margin:0 0 24px;font-size:15px;line-height:1.5">Ada permintaan reset password untuk akun Tanggal Tua kamu. Klik tombol di bawah untuk bikin password baru.</p>
      <p style="margin:0 0 24px"><a href="${escapeHtml(input.link)}" style="display:inline-block;background:#5c63c4;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 22px;border-radius:999px">Bikin password baru</a></p>
      <p style="margin:0 0 8px;font-size:13px;color:#5b5d78">Link ini berlaku ${RESET_TOKEN_TTL_MINUTES} menit dan hanya bisa dipakai sekali.</p>
      <p style="margin:0 0 16px;font-size:13px;color:#5b5d78">Kalau tombolnya nggak bisa diklik, salin link ini ke browser:<br><span style="word-break:break-all">${escapeHtml(input.link)}</span></p>
      <p style="margin:0;font-size:13px;color:#5b5d78">Kalau kamu nggak minta reset, abaikan email ini. Password kamu nggak berubah.</p>
    </div>
  </body>
</html>`;

  return { to: input.to, subject: 'Reset password Tanggal Tua', text, html };
}
