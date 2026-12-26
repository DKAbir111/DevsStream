import { Global, Module } from '@nestjs/common';
import { SeatUpdatesService } from './seat-updates.service.js';

@Global()
@Module({
  providers: [SeatUpdatesService],
  exports: [SeatUpdatesService],
})
export class LiveModule {}
