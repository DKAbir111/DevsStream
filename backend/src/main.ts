import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import type { NextFunction, Request, Response } from 'express';
import { AppModule } from './app.module.js';
import { config } from './config.js';

async function bootstrap() {
  // webhook needs the raw body
  const app = await NestFactory.create(AppModule, { rawBody: true });
  app.enableCors({ origin: config.frontendUrl, credentials: true, exposedHeaders: ['X-Server-Time'] });
  // the countdown uses the server clock
  app.use((_request: Request, response: Response, next: NextFunction) => {
    response.setHeader('X-Server-Time', new Date().toISOString());
    next();
  });
  await app.listen(process.env.PORT ?? 4000);
}
await bootstrap();