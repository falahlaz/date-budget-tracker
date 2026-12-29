import {
  Body,
  Controller,
  HttpCode,
  Logger,
  HttpStatus,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthenticatedUser, CurrentUser } from '@/common/decorators/current-user.decorator';
import { UserRateLimit } from '@/common/rate-limit/user-rate-limit';
import { QuotaSnapshot, UsageService } from '@/modules/entitlements/usage.service';
import { SCAN_PROVIDERS, ScanResult } from './scan.types';
import { ScanReceiptDto } from './dto/scan-receipt.dto';
import { ScanService } from './scan.service';

/** Ten scans a minute per account, Premium included: a CPU guard, not a plan limit. */
export const SCAN_RATE_LIMIT = { key: 'receipt_scan', limit: 10, windowMs: 60_000 };

@ApiTags('transactions')
@Controller('transactions')
export class ScanController {
  private readonly logger = new Logger(ScanController.name);

  constructor(
    private readonly scanner: ScanService,
    private readonly usage: UsageService,
  ) {}

  /**
   * Nothing is created: this only suggests fields for the quick-add form, which the user
   * confirms before saving through POST /transactions like any manual entry.
   *
   * Metered (PRD fondasi D): one unit of the monthly quota is reserved before OCR runs and
   * given back if the scan fails for any reason, so only a scan that produced suggestions
   * is ever counted. The quota lives here rather than in ScanService so the service, and
   * every parser test behind it, stays ignorant of plans.
   */
  @Post('scan')
  @HttpCode(HttpStatus.OK)
  @UserRateLimit(SCAN_RATE_LIMIT)
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['provider', 'file'],
      properties: {
        provider: { type: 'string', enum: [...SCAN_PROVIDERS] },
        file: { type: 'string', format: 'binary' },
      },
    },
  })
  @ApiOperation({ summary: 'Read a payment receipt screenshot into suggested transaction fields' })
  async scan(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ScanReceiptDto,
    @UploadedFile() file: Express.Multer.File | undefined,
  ): Promise<ScanResult & { quota: QuotaSnapshot }> {
    const reservation = await this.usage.reserve(user, 'receipt_scan');

    try {
      const result = await this.scanner.scan(dto.provider, file?.buffer);
      return { ...result, quota: reservation.snapshot };
    } catch (error) {
      // A failed refund must not mask why the scan failed; the user just loses one unit.
      await this.usage
        .release(user.id, reservation)
        .catch((releaseError: Error) =>
          this.logger.error(`could not release a scan reservation: ${releaseError.message}`),
        );
      throw error;
    }
  }
}
