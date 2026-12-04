import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength, MinLength } from 'class-validator';
import { IsNewPassword } from './new-password';

export class ResetPasswordDto {
  /**
   * Deliberately loose: a token of the wrong shape gets the same "invalid" answer from the
   * service as an expired one, rather than a validation error that says how tokens look.
   */
  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  token!: string;

  @IsNewPassword()
  newPassword!: string;
}
