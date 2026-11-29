import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { configureFrontend } from './frontend.js';

@Module({})
class FrontendTestModule {}

describe('frontend delivery', () => {
  let app: NestExpressApplication;
  let directory: string;

  beforeAll(async () => {
    directory = mkdtempSync(join(tmpdir(), 'taskpro-frontend-'));
    writeFileSync(join(directory, 'index.html'), '<html>TaskPro test</html>');
    writeFileSync(join(directory, 'app.js'), 'window.taskpro = true;');
    app = await NestFactory.create<NestExpressApplication>(FrontendTestModule, { logger: false });
    app.setGlobalPrefix('api');
    configureFrontend(app, directory);
    SwaggerModule.setup(
      'docs',
      app,
      SwaggerModule.createDocument(app, new DocumentBuilder().setTitle('TaskPro').build()),
    );
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    rmSync(directory, { recursive: true });
  });

  it('serves SPA deep links and static assets', async () => {
    await request(app.getHttpServer()).get('/home').accept('html').expect(200, '<html>TaskPro test</html>');
    await request(app.getHttpServer()).get('/app.js').expect(200, 'window.taskpro = true;');
  });

  it('preserves Swagger document endpoints', async () => {
    await request(app.getHttpServer()).get('/docs-json').expect(200).expect('Content-Type', /json/);
    await request(app.getHttpServer()).get('/docs-yaml').expect(200).expect('Content-Type', /yaml/);
  });

  it('keeps missing API routes, assets and non-GET requests out of the SPA', async () => {
    await request(app.getHttpServer()).get('/api/not-found').accept('html').expect(404).expect('Content-Type', /json/);
    await request(app.getHttpServer()).get('/missing.js').accept('html').expect(404);
    await request(app.getHttpServer()).post('/home').accept('html').expect(404);
  });
});
