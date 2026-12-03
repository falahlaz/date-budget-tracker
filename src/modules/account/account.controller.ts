import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthenticatedUser, CurrentUser } from '@/common/decorators/current-user.decorator';
import { UsageService } from '@/modules/entitlements/usage.service';

@ApiTags('account')
@Controller('account')
export class AccountController {
  constructor(private readonly usage: UsageService) {}

  /** This month's use of every metered feature, for the "Sisa scan bulan ini" line. */
  @Get('usage')
  @ApiOperation({ summary: "This month's usage and limit for every metered feature" })
  usageThisMonth(@CurrentUser() user: AuthenticatedUser) {
    return this.usage.snapshotAll(user);
  }
}
