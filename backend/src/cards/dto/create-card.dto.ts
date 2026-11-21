import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsDateString, IsIn, IsNotEmpty, IsString, Matches, ValidateIf } from 'class-validator';

import { MaxCodePoints } from '../../common/validators/max-code-points.decorator.js';
import { cardPriorities, type CardPriority } from '../card-priority.js';

export class CreateCardDto {
  @ApiProperty({ maxLength: 255 })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxCodePoints(255)
  @Matches(/^[^\0]*$/, { message: 'title must not contain null characters' })
  title: string;

  @ApiProperty()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @Matches(/^[^\0]*$/, { message: 'description must not contain null characters' })
  description: string;

  @ApiPropertyOptional({ enum: cardPriorities, default: 'none' })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsIn(cardPriorities)
  priority?: CardPriority;

  @ApiPropertyOptional({ type: String, format: 'date', description: 'Calendar date. Defaults to today in UTC.' })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @Matches(/^(?!0000)[0-9]{4}-[0-9]{2}-[0-9]{2}$/)
  @IsDateString({ strict: true })
  deadline?: string;
}
