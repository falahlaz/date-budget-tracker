import { Module } from '@nestjs/common';
import { ClockModule } from '@/common/clock/clock.module';
import { ConfigModule } from '@/config/config.module';
import { EntitlementsModule } from '@/modules/entitlements/entitlements.module';
import { PrismaModule } from '@/prisma/prisma.module';
import { UsersService } from '@/modules/users/users.service';

/**
 * A deliberately minimal context for CLI commands: config, clock, database, UsersService and
 * the entitlement services `user:premium` writes through.
 *
 * It leaves out the HTTP layer and the boot-time seed, so running a command can never
 * start a server or trigger the empty-database bootstrap as a side effect.
 */
@Module({
  imports: [ConfigModule, ClockModule, PrismaModule, EntitlementsModule],
  providers: [UsersService],
})
export class CliModule {}
