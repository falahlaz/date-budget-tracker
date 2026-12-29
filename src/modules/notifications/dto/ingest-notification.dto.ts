import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { NotificationSource } from '@prisma/client';
import { IsEnum, IsOptional, IsString } from 'class-validator';

/** The query half of an ingest request; the notification text itself is the raw body. */
export class IngestNotificationDto {
  @ApiProperty({ enum: NotificationSource })
  @IsEnum(NotificationSource, { message: 'source must be GOPAY or JAGO' })
  source!: NotificationSource;

  @ApiPropertyOptional({
    description: 'When the phone saw it, as epoch seconds or milliseconds. Defaults to now.',
  })
  @IsOptional()
  @IsString()
  at?: string;
}
