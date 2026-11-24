import { existsSync } from 'node:fs';
import { extname, join } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';

export function configureFrontend(app: NestExpressApplication, directory: string): void {
  const index = join(directory, 'index.html');
  if (!existsSync(index)) return;

  app.useStaticAssets(directory, { index: false });
  app.use((request: Request, response: Response, next: NextFunction) => {
    const path = request.path;
    if (
      !['GET', 'HEAD'].includes(request.method) ||
      /^\/(api|docs)(\/|$)/.test(path) ||
      /^\/docs-(json|yaml)$/.test(path) ||
      extname(path) !== '' ||
      !request.accepts('html')
    ) {
      next();
      return;
    }
    response.sendFile(index);
  });
}
