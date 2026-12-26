import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { SessionUser } from '../auth/session.service.js';
import { Clock } from '../common/clock.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RedisService } from '../common/redis.js';
import { findLonelySeats, type SeatInRow } from '../holds/seat-rules.js';
import { findOwnedSeats } from '../live/seat-updates.service.js';
import type { EventStatus } from '../generated/prisma/client.js';
import type { NewEvent } from './event-input.js';

export type EventLayout = NonNullable<Awaited<ReturnType<EventsService['loadLayout']>>>;

const ON_SALE_CACHE = 'events:on-sale';
const layoutCache = (eventId: number) => `event-layout:${eventId}`;

@Injectable()
export class EventsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly redis: RedisService,
  ) {}

  // saved in redis for 30s
  findOnSale() {
    return this.redis.cached(ON_SALE_CACHE, 30, async () => {
      const now = this.clock.now();
      const events = await this.prisma.event.findMany({
        where: { status: 'ON_SALE', startsAt: { gt: now } },
        select: {
          id: true, name: true, venue: true, startsAt: true, holdMinutes: true,
          sections: { select: { name: true, price: true }, orderBy: { sortOrder: 'asc' } },
          promotions: {
            select: { percentBps: true, sectionNames: true, endsAt: true },
            where: { kind: 'EARLY_BIRD', endsAt: { gt: now } },
            take: 1,
          },
        },
        orderBy: { startsAt: 'asc' },
      });
      return events.map(({ promotions, ...event }) => ({
        ...event,
        priceFrom: Math.min(...event.sections.map((section) => section.price)),
        earlyBird: promotions[0] ?? null,
      }));
    });
  }

  // seat map without status
  async findLayout(eventId: number, user: SessionUser): Promise<EventLayout> {
    const layout = await this.redis.cached(layoutCache(eventId), 60, () => this.loadLayout(eventId));
    if (!layout || (layout.status === 'DRAFT' && layout.organizerId !== user.id)) {
      throw new NotFoundException('Event not found');
    }
    return layout;
  }

  // never cached, always fresh
  async findTakenSeats(eventId: number) {
    return this.prisma.$transaction(
      async (tx) => {
        const event = await tx.event.findUnique({ where: { id: eventId }, select: { seatVersion: true } });
        if (!event) throw new NotFoundException('Event not found');
        return { version: event.seatVersion, taken: await findOwnedSeats(tx, { eventId }, this.clock.now()) };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  // close to stage and middle
  async findBestSeats(eventId: number, sectionId: number, count: number, user: SessionUser): Promise<number[]> {
    const layout = await this.findLayout(eventId, user);
    const section = layout.sections.find((item) => item.id === sectionId);
    if (!section || count > layout.maxSeats) return [];

    const taken = new Set((await this.findTakenSeats(eventId)).taken.map((seat) => seat.id));
    let best: { seatIds: number[]; score: number } | null = null;

    for (const [rowIndex, { label, seats }] of section.rows.entries()) {
      const row: SeatInRow[] = seats.map((seat) => ({ ...seat, row: label, taken: taken.has(seat.id) }));
      for (let start = 0; start + count <= row.length; start++) {
        const block = row.slice(start, start + count);
        if (block.some((seat) => seat.taken)) continue;
        const seatIds = block.map((seat) => seat.id);
        if (findLonelySeats(row, new Set(seatIds)).length > 0) continue;

        const distanceFromMiddle = Math.abs(start + count / 2 - row.length / 2);
        const score = rowIndex * 2 + distanceFromMiddle;
        if (!best || score < best.score) best = { seatIds, score };
      }
    }
    return best?.seatIds ?? [];
  }

  // for organizers
  findByOrganizer(organizerId: number) {
    return this.prisma.event.findMany({
      where: { organizerId },
      select: { id: true, name: true, venue: true, startsAt: true, status: true },
      orderBy: { id: 'asc' },
    });
  }

  async checkOwner(eventId: number, organizerId: number): Promise<void> {
    const event = await this.prisma.event.findFirst({ where: { id: eventId, organizerId }, select: { id: true } });
    if (!event) throw new NotFoundException('Event not found');
  }

  async create(organizerId: number, input: NewEvent): Promise<number> {
    const labels = input.sections.flatMap((section) => section.rows);
    if (new Set(labels).size !== labels.length) throw new ConflictException('Every row needs a different name');

    const eventId = await this.prisma.$transaction(async (tx) => {
      const event = await tx.event.create({
        data: {
          organizerId,
          name: input.name,
          venue: input.venue,
          startsAt: input.startsAt,
          status: input.status,
          maxSeats: input.maxSeats,
          promotions: {
            create: input.promotions.map((promotion) => ({ ...promotion, sectionNames: promotion.sectionNames ?? [] })),
          },
        },
      });
      for (const [index, section] of input.sections.entries()) {
        const { id } = await tx.section.create({
          data: {
            eventId: event.id,
            name: section.name,
            price: section.price,
            sortOrder: index,
            rows: { createMany: { data: section.rows.map((label) => ({ eventId: event.id, label })) } },
          },
        });
        // fast insert for many seats
        await tx.$executeRaw`
          INSERT INTO seats (row_id, number)
          SELECT seat_rows.id, number FROM seat_rows, generate_series(1, ${section.seatsPerRow}::int) AS number
          WHERE section_id = ${id} ORDER BY seat_rows.id, number`;
      }
      return event.id;
    });
    await this.clearCache(eventId);
    return eventId;
  }

  async update(eventId: number, changes: { name: string; venue: string; startsAt: Date; status: EventStatus }) {
    await this.prisma.event.update({ where: { id: eventId }, data: changes });
    await this.clearCache(eventId);
  }

  private async clearCache(eventId: number) {
    await this.redis.client.del(ON_SALE_CACHE, layoutCache(eventId));
  }

  async loadLayout(eventId: number) {
    return this.prisma.event.findUnique({
      where: { id: eventId },
      select: {
        id: true, organizerId: true, name: true, venue: true, startsAt: true, status: true, maxSeats: true,
        holdMinutes: true,
        promotions: {
          select: { kind: true, percentBps: true, sectionNames: true, minSeats: true, endsAt: true },
          where: { kind: { not: 'COUPON' } }, // keep coupons secret
          orderBy: { code: 'asc' },
        },
        sections: {
          select: {
            id: true, name: true, price: true,
            rows: {
              select: { label: true, seats: { select: { id: true, number: true }, orderBy: { number: 'asc' } } },
              orderBy: { label: 'asc' },
            },
          },
          orderBy: { sortOrder: 'asc' },
        },
      },
    });
  }
}
