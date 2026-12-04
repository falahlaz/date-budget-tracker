import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Throttle } from '@nestjs/throttler';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { AuthenticatedUser, CurrentUser } from '@/common/decorators/current-user.decorator';
import { UserRateLimit } from '@/common/rate-limit/user-rate-limit';
import { Env } from '@/config/env.schema';
import {
  LOGIN_THROTTLER,
  LOGIN_THROTTLE_LIMIT,
  LOGIN_THROTTLE_TTL_MS,
  LoginThrottlerGuard,
} from '@/modules/auth/guards/login-throttler.guard';
import { REFRESH_COOKIE, refreshCookieOptions } from '@/modules/auth/refresh-cookie';
import { UsageService } from '@/modules/entitlements/usage.service';
import { AccountDataService, AccountExport } from './account-data.service';
import { DeleteAccountDto } from './dto/delete-account.dto';

export const EXPORT_RATE_LIMIT = { key: 'account_export', limit: 5, windowMs: 60 * 60 * 1000 };

@ApiTags('account')
@Controller('account')
export class AccountController {
  constructor(
    private readonly usage: UsageService,
    private readonly data: AccountDataService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /** This month's use of every metered feature, for the "Sisa scan bulan ini" line. */
  @Get('usage')
  @ApiOperation({ summary: "This month's usage and limit for every metered feature" })
  usageThisMonth(@CurrentUser() user: AuthenticatedUser) {
    return this.usage.snapshotAll(user);
  }

  /** PRD fondasi C.2: everything the user owns, as one JSON download. Always free. */
  @Get('export')
  @UserRateLimit(EXPORT_RATE_LIMIT)
  @ApiOperation({ summary: 'Download every row this account owns, as JSON' })
  async export(
    @CurrentUser('id') userId: number,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AccountExport> {
    const file = await this.data.export(userId);
    const day = file.exportedAt.slice(0, 10);
    response.setHeader(
      'Content-Disposition',
      `attachment; filename="tanggal-tua_ekspor_${day}.json"`,
    );
    response.setHeader('Cache-Control', 'no-store');
    return file;
  }

  /** PRD fondasi C.2: delete the account and everything in it, immediately and for good. */
  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(LoginThrottlerGuard)
  @Throttle({ [LOGIN_THROTTLER]: { limit: LOGIN_THROTTLE_LIMIT, ttl: LOGIN_THROTTLE_TTL_MS } })
  @ApiOperation({ summary: 'Delete the account and all of its data, permanently' })
  async deleteAccount(
    @CurrentUser('id') userId: number,
    @Body() dto: DeleteAccountDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.data.deleteAccount(userId, dto.password);
    response.clearCookie(REFRESH_COOKIE, refreshCookieOptions(this.config));
  }
}
