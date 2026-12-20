import { Transform } from 'class-transformer';
import { IsEmail, IsNotEmpty, IsString, MaxLength, MinLength, ValidateBy, ValidateIf } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import { SkipNormalization } from '../../common/decorators/skip-normalization.decorator.js';
import { MaxBytes } from '../../common/validators/max-bytes.decorator.js';
import { BCRYPT_MAX_PASSWORD_BYTES } from '../../common/security/hash-password.js';

export class UpdateProfileDto {
  @ApiProperty({ example: 'Ivetta', maxLength: 32 })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @ValidateBy({
    name: 'isPostgresUsername',
    validator: {
      validate: (value: unknown) =>
        typeof value === 'string' && !value.includes('\u0000') && Array.from(value).length <= 32,
      defaultMessage: () => 'username must contain at most 32 Unicode code points and must not contain NUL',
    },
  })
  username: string;

  @ApiProperty({ example: 'ivetta@example.com', maxLength: 255 })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsEmail()
  @MaxLength(255)
  email: string;

  @ApiPropertyOptional({
    example: 'NewPassword123!',
    minLength: 8,
    description: `Omit to keep the current password. Same rules as registration: at least 8 characters, at most ${BCRYPT_MAX_PASSWORD_BYTES} bytes in UTF-8.`,
  })
  // Absent means "keep the current password"; an explicit null or empty string is invalid, not a way to skip validation.
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @SkipNormalization()
  @IsString()
  @MinLength(8)
  @MaxBytes(BCRYPT_MAX_PASSWORD_BYTES)
  password?: string;
}
