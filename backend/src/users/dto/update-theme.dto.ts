import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';

import { THEMES, type Theme } from '../theme.js';

export class UpdateThemeDto {
  @ApiProperty({ enum: THEMES, example: 'violet' })
  @IsIn(THEMES)
  theme: Theme;
}
