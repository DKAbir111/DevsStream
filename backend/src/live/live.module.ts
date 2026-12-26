import { Global, Module } from '@nestjs/common';
import { EventsModule } from '../events/events.module.js';
import { SeatUpdatesService } from './seat-updates.service.js';
import { SeatsGateway } from './seats.gateway.js';

@Global()
@Module({
  imports: [EventsModule],
  providers: [SeatUpdatesService, SeatsGateway],
  exports: [SeatUpdatesService],
})
export class LiveModule {}
