import {
  ConflictException,
  HttpException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Clock } from '../common/clock.js';
import { PrismaService, type Transaction } from '../prisma/prisma.service.js';
import { RedisService } from '../common/redis.js';
import { config } from '../config.js';
import { type EventRules, loadEventRules } from '../events/pricing-rules.js';
import { SeatUpdatesService, type SeatUpdate } from '../live/seat-updates.service.js';
import { type Price, priceBooking, type SeatToPrice } from '../pricing/price-booking.js';
import { expireBookings, lockBooking, lockRowsOfSeats, releaseExpiredHolds } from './seat-locks.js';
import { checkMaxSeats, findLonelySeats, seatLabel, type Violation } from './seat-rules.js';

export interface HoldRequest {
  eventId: number;
  seatIds: number[];
  coupon: string | null;
}

type SeatToSave = SeatToPrice & { sectionId: number };

@Injectable()
export class HoldsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly redis: RedisService,
    private readonly seatUpdates: SeatUpdatesService,
  ) {}

  // price only, no booking
  async quote(request: HoldRequest): Promise<Price> {
    const now = this.clock.now();
    const event = await loadEventRules(this.prisma, request.eventId);
    this.checkEventIsOpen(event, now);
    return priceBooking(await this.loadSeats(this.prisma, request), event.promotions, request.coupon, now, event);
  }

  // hold all seats or none
  async create(userId: number, request: HoldRequest, idempotencyKey: string): Promise<number> {
    await this.limitRequests(userId);

    const result = await this.prisma.$transaction(async (tx) => {
      // stop double clicks
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR NO KEY UPDATE`;
      const previous = await this.findPreviousHold(tx, userId, request, idempotencyKey);
      if (previous) return { bookingId: previous, update: null };

      const now = this.clock.now();
      const event = await loadEventRules(tx, request.eventId);
      this.checkEventIsOpen(event, now);
      const seats = await this.loadSeats(tx, request);
      stopIfAny(checkMaxSeats(seats.length, event.maxSeats));

      // lock the rows
      const rowIds = await lockRowsOfSeats(tx, request.seatIds);
      const releasedSeats = await releaseExpiredHolds(tx, rowIds, now);
      await this.checkSeatsCanBeBooked(tx, rowIds, request.seatIds);

      const price = priceBooking(seats, event.promotions, request.coupon, now, event);
      const bookingId = await this.save(tx, userId, request, idempotencyKey, seats, price, now, event.holdMinutes);
      const changedSeats = [...new Set([...releasedSeats, ...request.seatIds])];
      return { bookingId, update: await this.seatUpdates.record(tx, request.eventId, changedSeats, now) };
    });

    if (result.update) await this.seatUpdates.publish(result.update);
    return result.bookingId;
  }

  // give seats back
  async release(userId: number, bookingId: number): Promise<void> {
    const update = await this.prisma.$transaction(async (tx) => {
      const now = this.clock.now();
      await lockBooking(tx, bookingId);
      const booking = await tx.booking.findFirst({ where: { id: bookingId, userId } });
      if (!booking) throw new NotFoundException('Booking not found');
      if (booking.status === 'EXPIRED') return null;
      if (booking.status !== 'HELD') throw new ConflictException('This booking is not on hold');

      const seatIds = await expireBookings(tx, [bookingId]);
      if (booking.expiresAt > now) await tx.booking.update({ where: { id: bookingId }, data: { expiresAt: now } });
      return this.seatUpdates.record(tx, booking.eventId, seatIds, now);
    });
    if (update) await this.seatUpdates.publish(update);
  }

  // run by the worker
  async expireOldHolds(): Promise<void> {
    const updates = await this.prisma.$transaction(async (tx) => {
      const now = this.clock.now();
      const expired = await tx.$queryRaw<{ id: number; eventId: number }[]>`
        SELECT id, event_id AS "eventId" FROM bookings WHERE status = 'HELD' AND expires_at <= ${now}
        ORDER BY id LIMIT 500 FOR UPDATE SKIP LOCKED`;
      const updates: SeatUpdate[] = [];
      const eventIds = [...new Set(expired.map((booking) => booking.eventId))].sort((a, b) => a - b);
      for (const eventId of eventIds) {
        const bookingIds = expired.filter((booking) => booking.eventId === eventId).map((booking) => booking.id);
        const seatIds = await expireBookings(tx, bookingIds);
        updates.push(await this.seatUpdates.record(tx, eventId, seatIds, now));
      }
      return updates;
    });
    for (const update of updates) await this.seatUpdates.publish(update);
  }

  private async limitRequests(userId: number) {
    const minute = Math.floor(this.clock.now().getTime() / 60_000);
    const key = `hold-limit:${userId}:${minute}`;
    const count = await this.redis.client.incr(key);
    if (count === 1) await this.redis.client.expire(key, 60);
    if (count > config.holdLimitPerMinute) {
      throw new HttpException('Too many tries. Please wait a minute and try again.', 429);
    }
  }

  private async findPreviousHold(tx: Transaction, userId: number, request: HoldRequest, idempotencyKey: string) {
    const booking = await tx.booking.findUnique({
      where: { userId_idempotencyKey: { userId, idempotencyKey } },
      select: { id: true, requestBody: true },
    });
    if (booking && booking.requestBody !== describe(request)) {
      throw new UnprocessableEntityException('This Idempotency-Key was already used for a different request');
    }
    return booking?.id;
  }

  private checkEventIsOpen(event: EventRules | null, now: Date): asserts event is EventRules {
    if (!event || event.status === 'DRAFT') throw new NotFoundException('Event not found');
    if (event.status !== 'ON_SALE' || now >= event.startsAt) {
      throw new UnprocessableEntityException('Tickets for this event are not on sale');
    }
  }

  private async loadSeats(db: Transaction, request: HoldRequest): Promise<SeatToSave[]> {
    const seats = await db.seat.findMany({
      where: { id: { in: request.seatIds }, row: { eventId: request.eventId } },
      include: { row: { include: { section: true } } },
    });
    if (seats.length !== request.seatIds.length) {
      throw new UnprocessableEntityException('All seats must belong to this event');
    }
    return seats.map(({ id, number, row }) => ({
      id,
      number,
      row: row.label,
      section: row.section.name,
      sectionId: row.sectionId,
      price: row.section.price,
    }));
  }

  private async checkSeatsCanBeBooked(tx: Transaction, rowIds: number[], seatIds: number[]) {
    const rows = await tx.seatRow.findMany({
      where: { id: { in: rowIds } },
      include: { seats: { include: { bookingSeats: { where: { active: true } } }, orderBy: { number: 'asc' } } },
      orderBy: { label: 'asc' },
    });
    const seatsByRow = rows.map((row) =>
      row.seats.map((seat) => ({ id: seat.id, row: row.label, number: seat.number, taken: seat.bookingSeats.length > 0 })),
    );
    const requested = new Set(seatIds);

    const unavailable = seatsByRow.flat().filter((seat) => seat.taken && requested.has(seat.id));
    if (unavailable.length > 0) {
      throw new ConflictException({
        message: 'Some seats are no longer available',
        unavailableSeats: unavailable.map((seat) => ({ id: seat.id, label: seatLabel(seat) })),
      });
    }

    stopIfAny(seatsByRow.flatMap((seats) => findLonelySeats(seats, requested)));
  }

  private async save(
    tx: Transaction,
    userId: number,
    request: HoldRequest,
    idempotencyKey: string,
    seats: SeatToSave[],
    price: Price,
    now: Date,
    holdMinutes: number,
  ): Promise<number> {
    const sectionIds = new Map(seats.map((seat) => [seat.id, seat.sectionId]));
    const booking = await tx.booking.create({
      data: {
        userId,
        eventId: request.eventId,
        idempotencyKey,
        requestBody: describe(request),
        coupon: request.coupon,
        gross: price.gross,
        earlyBird: price.earlyBird,
        subtotal: price.subtotal,
        discount: price.discount,
        discountCode: price.discountCode,
        serviceFee: price.serviceFee,
        vat: price.vat,
        payable: price.payable,
        createdAt: now,
        expiresAt: new Date(now.getTime() + holdMinutes * 60_000),
      },
    });
    await tx.bookingSeat.createMany({
      data: price.seats.map((seat) => ({
        bookingId: booking.id,
        seatId: seat.id,
        eventId: request.eventId,
        sectionId: sectionIds.get(seat.id) ?? 0,
        price: seat.price,
        earlyBird: seat.earlyBird,
        netPrice: seat.netPrice,
      })),
    });
    return booking.id;
  }
}

// same seats = same text
function describe(request: HoldRequest) {
  return JSON.stringify([request.eventId, [...request.seatIds].sort((a, b) => a - b), request.coupon]);
}

function stopIfAny(violations: Violation[]) {
  if (violations.length === 0) return;
  throw new UnprocessableEntityException({
    message: violations.map((violation) => violation.message).join(' '),
    violations,
  });
}
