import 'reflect-metadata';
import type { Request, Response } from 'express';
import { NestFactory } from '@nestjs/core';
import type { INestApplication } from '@nestjs/common';
import { ExpressAdapter } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { configureApp } from './app-config.js';
import { resolveWebOrigin } from './cors-config.js';

async function bootstrapApp(): Promise<INestApplication> {
  const app = await NestFactory.create(
    AppModule,
    new ExpressAdapter(),
    {
      cors: {
        origin: resolveWebOrigin(process.env.NODE_ENV, process.env.WEB_ORIGIN),
        credentials: true,
      },
    },
  );

  configureApp(app);
  await app.init();
  return app;
}

/**
 * Creates a Vercel-compatible request handler.
 *
 * The Nest application is initialized once per warm function instance and the
 * same initialization promise is shared by concurrent cold-start requests.
 */
export function createServerlessHandler(
  createApp: () => Promise<INestApplication>,
): (request: Request, response: Response) => Promise<void> {
  let appPromise: Promise<INestApplication> | undefined;

  return async (request: Request, response: Response): Promise<void> => {
    if (!appPromise) {
      appPromise = createApp().catch((error: unknown) => {
        // Permit a later invocation to retry initialization after a transient
        // bootstrap failure instead of permanently caching a rejected promise.
        appPromise = undefined;
        throw error;
      });
    }

    const app = await appPromise;
    const expressHandler = app.getHttpAdapter().getInstance();
    expressHandler(request, response);
  };
}

export default createServerlessHandler(bootstrapApp);
