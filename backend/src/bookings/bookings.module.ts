import { Module } from '@nestjs/common';
import { HoldsController } from '../holds/holds.controller.js';
import { HoldsService } from '../holds/holds.service.js';
import { FakeGatewayController } from '../payments/fake-gateway.controller.js';
import { FakeGatewayService } from '../payments/fake-gateway.service.js';
import { PaymentsService } from '../payments/payments.service.js';
import { WebhookController } from '../payments/webhook.controller.js';
import { TicketsService } from '../tickets/tickets.service.js';
import { BookingsController } from './bookings.controller.js';
import { BookingsService } from './bookings.service.js';

@Module({
  controllers: [HoldsController, BookingsController, WebhookController, FakeGatewayController],
  providers: [HoldsService, BookingsService, PaymentsService, TicketsService, FakeGatewayService],
})
export class BookingsModule {}
