import {
  IsEmail,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsString,
  Max,
  Min,
  ValidateIf,
  validateSync,
} from 'class-validator';
import { plainToInstance } from 'class-transformer';

enum NodeEnvironment {
  Development = 'development',
  Production = 'production',
  Test = 'test',
}

const usesSmtp = (env: EnvironmentVariables) => Boolean(env.SMTP_HOST);

const usesCloudinary = (env: EnvironmentVariables) =>
  Boolean(env.CLOUDINARY_CLOUD_NAME || env.CLOUDINARY_API_KEY || env.CLOUDINARY_API_SECRET);

export class EnvironmentVariables {
  @IsNumber()
  @Min(1)
  @Max(65535)
  PORT: number = 3000;

  @IsEnum(NodeEnvironment)
  NODE_ENV: NodeEnvironment;

  @IsString()
  @IsNotEmpty()
  POSTGRES_HOST: string;

  @IsNumber()
  @Min(1)
  @Max(65535)
  POSTGRES_PORT: number;

  @IsString()
  @IsNotEmpty()
  POSTGRES_USER: string;

  @IsString()
  @IsNotEmpty()
  POSTGRES_PASSWORD: string;

  @IsString()
  @IsNotEmpty()
  POSTGRES_DB: string;

  @IsString()
  @IsNotEmpty()
  JWT_SECRET: string;

  @IsInt()
  @Min(1)
  ACCESS_TOKEN_TTL_MINUTES: number = 15;

  @IsInt()
  @Min(1)
  REFRESH_TOKEN_TTL_DAYS: number;

  // Email is optional: without SMTP_HOST the application starts and Need help answers 503.
  // With it, an incomplete setup must fail at startup rather than on the first message.
  SMTP_HOST?: string;

  @ValidateIf(usesSmtp)
  @IsInt()
  @Min(1)
  @Max(65535)
  SMTP_PORT: number = 587;

  @ValidateIf((env: EnvironmentVariables) => usesSmtp(env) && Boolean(env.SMTP_PASSWORD))
  @IsString()
  @IsNotEmpty()
  SMTP_USER?: string;

  @ValidateIf((env: EnvironmentVariables) => usesSmtp(env) && Boolean(env.SMTP_USER))
  @IsString()
  @IsNotEmpty()
  SMTP_PASSWORD?: string;

  @ValidateIf(usesSmtp)
  @IsEmail({ allow_display_name: true })
  SMTP_FROM?: string;

  @ValidateIf(usesSmtp)
  @IsEmail()
  SUPPORT_EMAIL?: string;

  // Avatar storage is optional: with none of the three set the application starts and avatar upload answers 503.
  // With any of them set, an incomplete setup must fail at startup rather than on the first upload.
  @ValidateIf(usesCloudinary)
  @IsString()
  @IsNotEmpty()
  CLOUDINARY_CLOUD_NAME?: string;

  @ValidateIf(usesCloudinary)
  @IsString()
  @IsNotEmpty()
  CLOUDINARY_API_KEY?: string;

  @ValidateIf(usesCloudinary)
  @IsString()
  @IsNotEmpty()
  CLOUDINARY_API_SECRET?: string;
}

export function validate(config: Record<string, unknown>) {
  const validatedConfig = plainToInstance(EnvironmentVariables, config, {
    enableImplicitConversion: true,
  });

  const errors = validateSync(validatedConfig);

  if (errors.length > 0) {
    throw new Error(errors.toString());
  }

  return validatedConfig;
}
