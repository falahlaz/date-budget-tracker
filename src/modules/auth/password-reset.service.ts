import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, randomBytes } from 'node:crypto';
import { ClockService } from '@/common/clock/clock.service';
import { AppException } from '@/common/errors';
import { Env } from '@/config/env.schema';
import { MAIL_SERVICE, MailService } from '@/modules/mail/mail.service';
import {
  RESET_TOKEN_TTL_MINUTES,
  passwordResetEmail,
} from '@/modules/mail/templates/password-reset';
import { PrismaService } from '@/prisma/prisma.service';
import { UsersService } from '../users/users.service';

/** At most this many reset emails per account per rolling hour (PRD fondasi B.2 rule 5). */
export const RESET_EMAILS_PER_HOUR = 3;

const MINUTE_MS = 60_000;

function hashToken(rawToken: string): string {
  return createHash('sha256').update(rawToken).digest('hex');
}

/**
 * Password reset by email (PRD fondasi B, issue #24).
 *
 * The token rules mirror refresh tokens: 32 random bytes, only the SHA-256 is stored, and
 * the raw value exists nowhere but in the email. Every "no" -- unknown, used, expired,
 * superseded -- is the same answer, so the endpoint leaks nothing about a token's history.
 */
@Injectable()
export class PasswordResetService {
  private readonly logger = new Logger(PasswordResetService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly clock: ClockService,
    private readonly config: ConfigService<Env, true>,
    @Inject(MAIL_SERVICE) private readonly mail: MailService,
  ) {}

  get enabled(): boolean {
    return this.mail.enabled;
  }

  assertEnabled(): void {
    if (!this.enabled) {
      throw AppException.forbidden('password reset is not set up on this server');
    }
  }

  /**
   * Issues a reset link if `email` belongs to an account, and does nothing otherwise.
   *
   * The controller does not await this: whether the email exists, and whether the
   * per-hour cap was hit, must not show in the response's timing any more than in its body.
   */
  async requestReset(email: string): Promise<void> {
    const user = await this.users.findByEmail(email.trim());
    if (!user) return;

    const now = this.clock.now();
    const rawToken = randomBytes(32).toString('hex');

    // Count and insert under a lock on the user row: requests fired in parallel would
    // otherwise all count the same "recent" rows and each send an email past the cap.
    const issued = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${user.id} FOR UPDATE`;

      const recent = await tx.passwordResetToken.count({
        where: { userId: user.id, createdAt: { gt: new Date(now.getTime() - 60 * MINUTE_MS) } },
      });
      if (recent >= RESET_EMAILS_PER_HOUR) return false;

      // Only the newest link works: anything still outstanding is superseded.
      await tx.passwordResetToken.updateMany({
        where: { userId: user.id, usedAt: null },
        data: { usedAt: now },
      });
      await tx.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash: hashToken(rawToken),
          expiresAt: new Date(now.getTime() + RESET_TOKEN_TTL_MINUTES * MINUTE_MS),
          createdAt: now,
        },
      });
      return true;
    });

    if (!issued) {
      this.logger.warn(`reset email cap reached for user #${user.id}; not sending`);
      return;
    }

    const link = `${this.config.get('APP_PUBLIC_URL', { infer: true })}/reset-password?token=${rawToken}`;
    await this.mail.send(
      passwordResetEmail({ to: user.email, displayName: user.displayName, link }),
    );
    this.logger.log(`reset email sent to user #${user.id}`);
  }

  /**
   * Sets a new password from a reset link.
   *
   * One DB transaction: the token is claimed with a conditional update (so a double submit
   * can only ever win once), the password changes, every refresh token is revoked -- every
   * device signs out, as with a password change -- and any other outstanding link dies.
   */
  async resetPassword(rawToken: string, newPassword: string): Promise<void> {
    const now = this.clock.now();
    const token = await this.prisma.passwordResetToken.findUnique({
      where: { tokenHash: hashToken(rawToken) },
    });

    if (!token || token.usedAt !== null || token.expiresAt <= now) {
      throw invalidToken();
    }

    const passwordHash = await this.users.hashPassword(newPassword);

    await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.passwordResetToken.updateMany({
        where: { id: token.id, usedAt: null },
        data: { usedAt: now },
      });

      if (claimed.count === 0) throw invalidToken();

      await tx.user.update({ where: { id: token.userId }, data: { passwordHash } });
      await tx.refreshToken.updateMany({
        where: { userId: token.userId, revokedAt: null },
        data: { revokedAt: now },
      });
      await tx.passwordResetToken.updateMany({
        where: { userId: token.userId, usedAt: null },
        data: { usedAt: now },
      });
    });

    this.logger.log(`password reset for user #${token.userId}`);
  }
}

function invalidToken(): AppException {
  return AppException.validation('this reset link is invalid or has expired', [
    { field: 'token', constraint: 'invalid' },
  ]);
}
