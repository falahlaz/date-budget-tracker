import { Global, Module } from '@nestjs/common';
import { EntitlementsService } from './entitlements.service';
import { PremiumGrantsService } from './premium-grants.service';
import { PremiumGuard } from './premium.guard';
import { UsageService } from './usage.service';

/** Global so any feature module can lock itself down without importing anything. */
@Global()
@Module({
  providers: [EntitlementsService, UsageService, PremiumGrantsService, PremiumGuard],
  exports: [EntitlementsService, UsageService, PremiumGrantsService, PremiumGuard],
})
export class EntitlementsModule {}
