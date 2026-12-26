import { Global, Module } from '@nestjs/common';
import { Clock } from './clock.js';
import { Queues } from './queues.js';
import { RedisService } from './redis.js';

@Global()
@Module({
  providers: [Clock, RedisService, Queues],
  exports: [Clock, RedisService, Queues],
})
export class CommonModule {}
