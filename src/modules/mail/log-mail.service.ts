import { Injectable, Logger } from '@nestjs/common';
import { MailMessage, MailService } from './mail.service';

/**
 * Development and test driver: the email, link included, goes to the log and nowhere
 * else. env.schema refuses it in production.
 */
@Injectable()
export class LogMailService implements MailService {
  readonly enabled = true;
  private readonly logger = new Logger('Mail');

  send(message: MailMessage): Promise<void> {
    this.logger.log(`to=${message.to} subject="${message.subject}"\n${message.text}`);
    return Promise.resolve();
  }
}

/** MAIL_DRIVER=disabled: nothing can be sent, and every feature that needs email says so. */
@Injectable()
export class DisabledMailService implements MailService {
  readonly enabled = false;

  send(): Promise<void> {
    return Promise.reject(new Error('email is disabled on this server (MAIL_DRIVER=disabled)'));
  }
}
