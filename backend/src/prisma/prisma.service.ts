import { Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { config } from '../config.js';
import { type Prisma, PrismaClient } from '../generated/prisma/client.js';

export type Transaction = Prisma.TransactionClient;

type Options = Prisma.PrismaClientOptions & { log: [{ emit: 'event'; level: 'query' }] };

@Injectable()
export class PrismaService extends PrismaClient<Options> implements OnApplicationShutdown {
  queryCount = 0; // used in tests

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
      log: [{ emit: 'event', level: 'query' }],
      // wait longer when many people book
      transactionOptions: { maxWait: 20_000, timeout: 20_000 },
    });
    this.$on('query', () => this.queryCount++);
  }

  async onApplicationShutdown() {
    await this.$disconnect();
  }
}
