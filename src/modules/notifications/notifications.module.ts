import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { text } from 'express';
import { TransactionsModule } from '../transactions/transactions.module';
import { DeviceTokensController } from './device-tokens.controller';
import { DeviceTokensService } from './device-tokens.service';
import { IngestController } from './ingest.controller';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';
import { DEFAULT_PAYMENT_TEMPLATES, PAYMENT_TEMPLATES } from './parser/parse-notification';

@Module({
  imports: [TransactionsModule],
  controllers: [IngestController, DeviceTokensController, NotificationsController],
  providers: [
    NotificationsService,
    DeviceTokensService,
    { provide: PAYMENT_TEMPLATES, useValue: DEFAULT_PAYMENT_TEMPLATES },
  ],
})
export class NotificationsModule implements NestModule {
  /** Nest only parses JSON and forms by itself; the phone sends plain text. */
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(text({ type: 'text/plain', limit: '16kb' })).forRoutes(IngestController);
  }
}
