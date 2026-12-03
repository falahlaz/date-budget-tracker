import { Module } from '@nestjs/common';
import { ReceiptsModule } from '@/modules/receipts/receipts.module';
import { UsersModule } from '@/modules/users/users.module';
import { AccountDataService } from './account-data.service';
import { AccountController } from './account.controller';

@Module({
  imports: [UsersModule, ReceiptsModule],
  controllers: [AccountController],
  providers: [AccountDataService],
})
export class AccountModule {}
