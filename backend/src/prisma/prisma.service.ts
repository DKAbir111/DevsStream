import { Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { config } from '../config.js';
import { type Prisma, PrismaClient } from '../generated/prisma/client.js';

export type Transaction = Prisma.TransactionClient;

@Injectable()
export class PrismaService extends PrismaClient implements OnApplicationShutdown {
  constructor() {
    const logger = new Logger(PrismaService.name);
    super({
      adapter: new PrismaPg(
        // always use UTC time
        { connectionString: config.databaseUrl, max: 20, options: '-c timezone=UTC' },
        // don't crash if the database restarts
        {
          onPoolError: (error) => logger.error(error.message),
          onConnectionError: (error) => logger.error(error.message),
        },
      ),
      // wait longer when many people book
      transactionOptions: { maxWait: 20_000, timeout: 20_000 },
    });
  }

  async onApplicationShutdown() {
    await this.$disconnect();
  }
}
