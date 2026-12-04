import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Env } from '@/config/env.schema';
import { MailMessage, MailService } from './mail.service';

const RESEND_URL = 'https://api.resend.com/emails';
const TIMEOUT_MS = 10_000;

/**
 * Production driver: Resend's HTTP API with plain fetch, no SDK (PRD fondasi B.1).
 * The sending domain must be verified in Resend (SPF/DKIM) or mail lands in spam.
 */
@Injectable()
export class ResendMailService implements MailService {
  readonly enabled = true;

  constructor(private readonly config: ConfigService<Env, true>) {}

  async send(message: MailMessage): Promise<void> {
    const response = await fetch(RESEND_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.config.get('RESEND_API_KEY', { infer: true })}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: this.config.get('MAIL_FROM', { infer: true }),
        to: [message.to],
        subject: message.subject,
        text: message.text,
        html: message.html,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });

    if (!response.ok) {
      // The body names the problem (unverified domain, bad key) but never echoes the key.
      const detail = await response.text().catch(() => '');
      throw new Error(`Resend answered ${response.status}: ${detail.slice(0, 300)}`);
    }
  }
}
