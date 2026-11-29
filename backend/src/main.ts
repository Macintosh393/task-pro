import { NestFactory, Reflector } from '@nestjs/core';
import { ClassSerializerInterceptor, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module.js';
import type { EnvironmentVariables } from './config/environment-variables.js';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { join } from 'node:path';
import { configureFrontend } from './frontend.js';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.setGlobalPrefix('api');

  const config = app.get<ConfigService<EnvironmentVariables, true>>(ConfigService);
  if (config.get('NODE_ENV', { infer: true }) !== 'production') {
    app.enableCors({ origin: true, credentials: true });
  }
  configureFrontend(app, join(import.meta.dirname, '../public'));

  app.use(cookieParser());
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.useGlobalInterceptors(new ClassSerializerInterceptor(app.get(Reflector)));

  const documentConfig = new DocumentBuilder()
    .setTitle('Task Pro')
    .setDescription('')
    .setVersion('0.1')
    .addBearerAuth()
    .addCookieAuth('accessToken')
    .build();

  const documentFactory = () => SwaggerModule.createDocument(app, documentConfig);
  SwaggerModule.setup('docs', app, documentFactory, { swaggerOptions: { persistAuthorization: true } });

  await app.listen(config.get('PORT', { infer: true }));
}
await bootstrap();
