import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsDateString, IsIn, IsNotEmpty, IsString, Matches, ValidateIf } from 'class-validator';

import { MaxCodePoints } from '../../common/validators/max-code-points.decorator.js';
import { cardPriorities, type CardPriority } from '../card-priority.js';

/**
 * Partial update: an omitted field keeps its stored value, and a present field follows the
 * same rules as on creation. `null` is rejected rather than treated as "omitted", since none
 * of the columns is nullable. A new deadline must be today or later (UTC); the service lets
 * an already overdue deadline stay as it is when it is sent back unchanged.
 */
export class UpdateCardDto {
  @ApiPropertyOptional({ maxLength: 255 })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsString()
  @IsNotEmpty()
  @MaxCodePoints(255)
  @Matches(/^[^\0]*$/, { message: 'title must not contain null characters' })
  title?: string;

  @ApiPropertyOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsString()
  @IsNotEmpty()
  @Matches(/^[^\0]*$/, { message: 'description must not contain null characters' })
  description?: string;

  @ApiPropertyOptional({ enum: cardPriorities })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsIn(cardPriorities)
  priority?: CardPriority;

  @ApiPropertyOptional({ type: String, format: 'date', description: 'Calendar date, today or later (UTC).' })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @Matches(/^(?!0000)[0-9]{4}-[0-9]{2}-[0-9]{2}$/)
  @IsDateString({ strict: true })
  deadline?: string;
}
