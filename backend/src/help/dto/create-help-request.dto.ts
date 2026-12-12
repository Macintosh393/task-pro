import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsNotEmpty, IsString, Matches } from 'class-validator';

import { MaxCodePoints } from '../../common/validators/max-code-points.decorator.js';

export const HELP_COMMENT_MAX_LENGTH = 2000;

export class CreateHelpRequestDto {
  @ApiProperty({ example: 'user@example.com', maxLength: 255, description: 'Where support should reply' })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  // Shown in the form as is: the browser check lets a few invalid addresses through.
  @IsEmail({}, { message: 'Please enter a valid email address' })
  @MaxCodePoints(255)
  email: string;

  @ApiProperty({ example: 'I cannot move a card to another column.', maxLength: HELP_COMMENT_MAX_LENGTH })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxCodePoints(HELP_COMMENT_MAX_LENGTH)
  @Matches(/^[^\0]*$/, { message: 'comment must not contain null characters' })
  comment: string;
}
