import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configureApp } from './app-config.js';
import { resolveWebOrigin } from './cors-config.js';

async function bootstrap(): Promise<void> {
  const webOrigin = resolveWebOrigin(process.env.NODE_ENV, process.env.WEB_ORIGIN);
  const app = await NestFactory.create(AppModule, { cors: { origin: webOrigin, credentials: true } });
  configureApp(app);
  const port = Number(process.env.PORT ?? process.env.API_PORT ?? 4000);
  await app.listen(port, '0.0.0.0');
  // eslint-disable-next-line no-console
  console.log(`GAME9K API listening on :${port}/v1`);
}

void bootstrap();
