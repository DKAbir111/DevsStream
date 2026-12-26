import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';

async function bootstrap() {
  // webhook needs the raw body
  const app = await NestFactory.create(AppModule, { rawBody: true });
  app.enableCors({ origin: 'http://localhost:3000', credentials: true });
  await app.listen(process.env.PORT ?? 4000);
}
await bootstrap();