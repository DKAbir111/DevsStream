import { Body, Controller, Delete, Headers, HttpCode, Param, Post } from '@nestjs/common';
import { z } from 'zod';
import { CurrentUser, OnlyFor } from '../auth/auth.guard.js';
import type { SessionUser } from '../auth/session.service.js';
import { BookingsService } from '../bookings/bookings.service.js';
import { idSchema, validate } from '../common/validate.js';
import { HoldsService } from './holds.service.js';

export const couponSchema = z
  .string()
  .trim()
  .toUpperCase()
  .max(50)
  .nullish()
  .transform((coupon) => coupon || null);

export const holdSchema = z.object({
  eventId: idSchema,
  seatIds: z
    .array(idSchema)
    .min(1, 'select at least one seat')
    .max(100)
    .transform((ids) => [...new Set(ids)]),
  coupon: couponSchema,
});
const keySchema = z.string({ error: 'Idempotency-Key header is required' }).trim().min(1).max(200);

@OnlyFor('CUSTOMER')
@Controller('holds')
export class HoldsController {
  constructor(
    private readonly holds: HoldsService,
    private readonly bookings: BookingsService,
  ) {}

  @Post()
  async create(@CurrentUser() user: SessionUser, @Body() body: unknown, @Headers('idempotency-key') key: unknown) {
    const bookingId = await this.holds.create(user.id, validate(holdSchema, body), validate(keySchema, key));
    return this.bookings.findOne(user.id, bookingId);
  }

  @Post('quote')
  @HttpCode(200)
  quote(@Body() body: unknown) {
    return this.holds.quote(validate(holdSchema, body));
  }

  @Delete(':id')
  @HttpCode(204)
  // give seats back
  async release(@CurrentUser() user: SessionUser, @Param('id') id: string) {
    await this.holds.release(user.id, validate(idSchema, id));
  }
}
