import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';

export const NOTIFICATION_VIEWS = ['review', 'history'] as const;
export type NotificationView = (typeof NOTIFICATION_VIEWS)[number];

export class QueryNotificationsDto {
  @ApiPropertyOptional({ enum: NOTIFICATION_VIEWS, default: 'review' })
  @IsOptional()
  @IsIn(NOTIFICATION_VIEWS)
  view?: NotificationView;
}
