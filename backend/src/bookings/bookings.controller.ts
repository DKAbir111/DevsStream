import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { z } from 'zod';
import { CurrentUser, OnlyFor } from '../auth/auth.guard.js';
import type { SessionUser } from '../auth/session.service.js';
import { idSchema, validate } from '../common/validate.js';
import { PaymentsService } from '../payments/payments.service.js';
import { BookingsService } from './bookings.service.js';

const cancelSchema = z.object({
  seatIds: z.array(idSchema).min(1, 'select at least one seat').transform((ids) => [...new Set(ids)]),
});

@OnlyFor('CUSTOMER')
@Controller('bookings')
export class BookingsController {
  constructor(
    private readonly bookings: BookingsService,
    private readonly payments: PaymentsService,
  ) {}

  @Get()
  findAll(@CurrentUser() user: SessionUser) {
    return this.bookings.findAll(user.id);
  }

  @Get(':id')
  findOne(@CurrentUser() user: SessionUser, @Param('id') id: string) {
    return this.bookings.findOne(user.id, validate(idSchema, id));
  }

  @Post(':id/payments')
  startPayment(@CurrentUser() user: SessionUser, @Param('id') id: string) {
    return this.payments.start(user.id, validate(idSchema, id));
  }

  @Post(':id/cancel')
  @HttpCode(200)
  async cancel(@CurrentUser() user: SessionUser, @Param('id') id: string, @Body() body: unknown) {
    const bookingId = validate(idSchema, id);
    await this.bookings.cancelSeats(user.id, bookingId, validate(cancelSchema, body).seatIds);
    return this.bookings.findOne(user.id, bookingId);
  }
}
