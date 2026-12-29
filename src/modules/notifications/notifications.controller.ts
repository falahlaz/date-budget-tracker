import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import {
  TransactionResponse,
  toTransactionResponse,
} from '@/modules/transactions/transaction.mapper';
import { ConfirmNotificationDto } from './dto/confirm-notification.dto';
import { QueryNotificationsDto } from './dto/query-notifications.dto';
import { NotificationResponse } from './notification.mapper';
import { NotificationsService } from './notifications.service';

@ApiTags('payment-notifications')
@Controller('payment-notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  @ApiOperation({ summary: 'Notifications waiting for review, or the ones already handled' })
  list(
    @CurrentUser('id') userId: number,
    @Query() query: QueryNotificationsDto,
  ): Promise<NotificationResponse[]> {
    return this.notifications.list(userId, query.view ?? 'review');
  }

  @Post(':id/confirm')
  @ApiOperation({ summary: 'Record a notification as a transaction' })
  async confirm(
    @CurrentUser('id') userId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ConfirmNotificationDto,
  ): Promise<TransactionResponse> {
    return toTransactionResponse(await this.notifications.confirm(userId, id, dto));
  }

  @Post(':id/dismiss')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Leave a notification unrecorded' })
  dismiss(@CurrentUser('id') userId: number, @Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.notifications.dismiss(userId, id);
  }

  @Post(':id/split')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Undo a merge: the merged notification goes back to review' })
  split(@CurrentUser('id') userId: number, @Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.notifications.split(userId, id);
  }
}
