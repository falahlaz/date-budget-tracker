import { applyDecorators } from '@nestjs/common';
import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength, MinLength } from 'class-validator';

/**
 * The one definition of an acceptable new password (PRD fondasi B.2 rule 7), shared by
 * change-password and reset-password so the two can never drift apart.
 */
export const IsNewPassword = () =>
  applyDecorators(
    ApiProperty({ minLength: 8, maxLength: 200 }),
    IsString(),
    MinLength(8, { message: 'newPassword must be at least 8 characters' }),
    MaxLength(200),
  );
