import { Injectable } from '@nestjs/common';
import { DeviceToken } from '@prisma/client';
import { createHash, randomBytes } from 'node:crypto';
import { AppException } from '@/common/errors';
import { PrismaService } from '@/prisma/prisma.service';

const TOKEN_PREFIX = 'dbt_';

function hashToken(rawToken: string): string {
  return createHash('sha256').update(rawToken).digest('hex');
}

/** Credentials for the phone. Stored as digests, like refresh tokens. */
@Injectable()
export class DeviceTokensService {
  constructor(private readonly prisma: PrismaService) {}

  list(userId: number): Promise<DeviceToken[]> {
    return this.prisma.deviceToken.findMany({ where: { userId }, orderBy: { id: 'desc' } });
  }

  /** The raw token exists only in this return value; it cannot be shown again. */
  async create(userId: number, name: string): Promise<{ device: DeviceToken; token: string }> {
    const token = TOKEN_PREFIX + randomBytes(32).toString('base64url');
    const device = await this.prisma.deviceToken.create({
      data: { userId, name, tokenHash: hashToken(token) },
    });
    return { device, token };
  }

  async revoke(userId: number, id: number): Promise<void> {
    const { count } = await this.prisma.deviceToken.deleteMany({ where: { id, userId } });
    if (count === 0) throw AppException.notFound(`device token ${id} not found`);
  }

  /** The user a token belongs to, or null when it is unknown or revoked. */
  async authenticate(rawToken: string): Promise<number | null> {
    if (!rawToken.startsWith(TOKEN_PREFIX)) return null;

    const device = await this.prisma.deviceToken.findUnique({
      where: { tokenHash: hashToken(rawToken) },
    });
    if (!device) return null;

    // updateMany: a revoke landing in between must not turn into a 500.
    await this.prisma.deviceToken.updateMany({
      where: { id: device.id },
      data: { lastUsedAt: new Date() },
    });
    return device.userId;
  }
}
