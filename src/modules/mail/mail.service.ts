/**
 * Outbound email (PRD fondasi B.1). Domain code only sees this interface -- the same shape
 * as StorageService -- so switching provider is one class and one provider binding.
 */
export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export interface MailService {
  /** False when this server sends no email at all (MAIL_DRIVER=disabled). */
  readonly enabled: boolean;
  send(message: MailMessage): Promise<void>;
}

export const MAIL_SERVICE = Symbol('MAIL_SERVICE');
