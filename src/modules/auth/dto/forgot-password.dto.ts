import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, MaxLength } from 'class-validator';

export class ForgotPasswordDto {
  @ApiProperty({ example: 'falah@example.com' })
  @IsEmail({}, { message: 'email must be a valid email address' })
  @MaxLength(191)
  email!: string;
}
