import 'dotenv/config';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { type Job, Worker } from 'bullmq';
import { AppModule } from './app.module.js';
import { Queues, redisConnection } from './common/queues.js';
import { HoldsService } from './holds/holds.service.js';
import { FakeGatewayService } from './payments/fake-gateway.service.js';
import { TicketsService } from './tickets/tickets.service.js';

// background jobs, no HTTP
const app = await NestFactory.createApplicationContext(AppModule);
const logger = new Logger('Worker');
const holds = app.get(HoldsService);
const tickets = app.get(TicketsService);
const gateway = app.get(FakeGatewayService);

const { background } = app.get(Queues);
await background.upsertJobScheduler('expire-holds', { every: 500 }, { name: 'expire-holds' });
await background.upsertJobScheduler('missing-tickets', { every: 5000 }, { name: 'missing-tickets' });

const workers = [
  new Worker(
    'background',
    async (job: Job<{ bookingId: number }>) => {
      if (job.name === 'expire-holds') await holds.expireOldHolds();
      if (job.name === 'missing-tickets') await tickets.createMissing();
      if (job.name === 'create-tickets') await tickets.createForBooking(job.data.bookingId);
    },
    { connection: redisConnection, concurrency: 5 },
  ),
  new Worker('fake-gateway', (job: Job<{ body: string }>) => gateway.sendWebhook(job.data.body), {
    connection: redisConnection,
    concurrency: 5,
  }),
];
for (const worker of workers) {
  worker.on('failed', (job, error) => logger.error(`Job ${job?.name} failed: ${error.message}`));
  worker.on('error', (error) => logger.error(error.message));
}
logger.log('Worker is ready');

async function stop() {
  await Promise.all(workers.map((worker) => worker.close())); // finish running jobs
  await app.close();
  process.exit(0);
}
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
