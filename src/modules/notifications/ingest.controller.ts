import { Body, Controller, HttpCode, HttpStatus, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBody, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { Public } from '@/common/decorators/public.decorator';
import { DeviceTokenGuard } from './device-token.guard';
import { IngestNotificationDto } from './dto/ingest-notification.dto';
import { IngestResult, NotificationsService } from './notifications.service';

/**
 * The phone's only door.
 *
 * The body is plain text, title on the first line, because MacroDroid pastes notification
 * text in without escaping: one quote or line break would make a JSON body invalid. It is
 * a body and not a query parameter so payment details stay out of access logs.
 */
@ApiTags('payment-notifications')
@Controller('ingest')
export class IngestController {
  constructor(private readonly notifications: NotificationsService) {}

  @Public() // out of the JWT guard, into the device token one
  @UseGuards(DeviceTokenGuard)
  @Post('notifications')
  @HttpCode(HttpStatus.OK)
  @ApiConsumes('text/plain')
  @ApiBody({ schema: { type: 'string' } })
  @ApiOperation({ summary: 'Take in one payment notification from a phone' })
  ingest(
    @CurrentUser('id') userId: number,
    @Query() query: IngestNotificationDto,
    @Body() body: unknown,
  ): Promise<IngestResult> {
    return this.notifications.ingest(userId, query.source, body, query.at);
  }
}
