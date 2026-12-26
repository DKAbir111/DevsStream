import { Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { Queue } from 'bullmq';
import { config } from '../config.js';

export const redisConnection = { url: config.redisUrl, maxRetriesPerRequest: null };

const cleanUp = { removeOnComplete: true, removeOnFail: 100 };

@Injectable()
export class Queues implements OnApplicationShutdown {
  // holds and tickets
  readonly background = new Queue('background', { connection: redisConnection, defaultJobOptions: cleanUp });
  // fake payments
  readonly gateway = new Queue('fake-gateway', { connection: redisConnection, defaultJobOptions: cleanUp });

  async onApplicationShutdown() {
    await Promise.all([this.background.close(), this.gateway.close()]);
  }
}
