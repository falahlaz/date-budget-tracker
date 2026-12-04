import { ApiProperty } from '@nestjs/swagger';
import { Equals, IsString, MaxLength, MinLength } from 'class-validator';

export const DELETE_CONFIRMATION = 'HAPUS';

export class DeleteAccountDto {
  @ApiProperty({ description: 'The current password' })
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  password!: string;

  @ApiProperty({ example: DELETE_CONFIRMATION, description: 'Must be exactly "HAPUS"' })
  @Equals(DELETE_CONFIRMATION, { message: 'confirmation must be "HAPUS"' })
  confirmation!: string;
}
