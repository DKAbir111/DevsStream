import { Controller, Get, Param, Query } from '@nestjs/common';
import { z } from 'zod';
import { CurrentUser, OnlyFor } from '../auth/auth.guard.js';
import type { SessionUser } from '../auth/session.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { idSchema, validate } from '../common/validate.js';
import { EventsService } from '../events/events.service.js';
import { type BookingFilters, bookingList, dailySales, sectionSales } from './report-queries.js';

const DAY = 24 * 60 * 60 * 1000;

const rangeSchema = z
  .object({ from: z.iso.date(), to: z.iso.date() })
  .refine(({ from, to }) => from <= to, 'The first day must be before the last day')
  .refine(({ from, to }) => Date.parse(to) - Date.parse(from) <= 366 * DAY, 'Please choose at most one year');

const listSchema = z.object({
  email: z.string().trim().max(200).optional(),
  status: z.enum(['', 'HELD', 'EXPIRED', 'PAID', 'REFUND_DUE', 'CANCELLED']).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  cursor: z // last booking of the previous page
    .string()
    .regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z_\d{1,15}$/)
    .optional(),
});

@OnlyFor('ORGANIZER')
@Controller('organizer/events/:id/reports')
export class ReportsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventsService,
  ) {}

  @Get('daily-sales')
  async dailySales(@CurrentUser() user: SessionUser, @Param('id') id: string, @Query() query: unknown) {
    const eventId = await this.checkEvent(id, user);
    const { from, to } = validate(rangeSchema, query);
    return this.prisma.$queryRaw(dailySales(eventId, from, to));
  }

  @Get('sections')
  async sections(@CurrentUser() user: SessionUser, @Param('id') id: string, @Query() query: unknown) {
    const eventId = await this.checkEvent(id, user);
    const { from, to } = validate(rangeSchema, query);
    return this.prisma.$queryRaw(sectionSales(eventId, from, to));
  }

  @Get('bookings')
  async bookings(@CurrentUser() user: SessionUser, @Param('id') id: string, @Query() query: unknown) {
    const eventId = await this.checkEvent(id, user);
    const { from, to } = validate(rangeSchema, query);
    const { email, status, limit, cursor } = validate(listSchema, query);

    const filters: BookingFilters = { email, status };
    if (cursor) {
      const [createdAt = '', bookingId] = cursor.split('_');
      filters.before = { createdAt, id: Number(bookingId) };
    }
    // one extra row = there is a next page
    const rows = await this.prisma.$queryRaw<{ id: number; createdAt: Date }[]>(
      bookingList(eventId, from, to, filters, limit + 1),
    );
    const bookings = rows.slice(0, limit);
    const last = bookings.at(-1);
    const nextCursor = rows.length > limit && last ? `${last.createdAt.toISOString()}_${last.id}` : null;
    return { bookings, nextCursor };
  }

  @Get('payment-problems')
  async paymentProblems(@CurrentUser() user: SessionUser, @Param('id') id: string) {
    const payments = await this.prisma.payment.findMany({
      where: { eventId: await this.checkEvent(id, user), problem: { not: null } },
      include: { booking: { include: { user: { select: { email: true } } } } },
      orderBy: { id: 'desc' },
      take: 50,
    });
    return payments.map(({ id, bookingId, status, amount, problem, createdAt, booking }) => ({
      id, bookingId, email: booking.user.email, status, amount, problem, createdAt,
    }));
  }

  // only your own events
  private async checkEvent(id: string, user: SessionUser) {
    const eventId = validate(idSchema, id);
    await this.events.checkOwner(eventId, user.id);
    return eventId;
  }
}
