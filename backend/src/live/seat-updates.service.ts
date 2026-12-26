import { Injectable, Logger } from '@nestjs/common';
import type { Transaction } from '../prisma/prisma.service.js';
import { RedisService } from '../common/redis.js';
import { config } from '../config.js';
import type { Prisma } from '../generated/prisma/client.js';

export type SeatStatus = 'AVAILABLE' | 'HELD' | 'SOLD';

export interface SeatUpdate {
  eventId: number;
  version: number;
  seats: { id: number; status: SeatStatus }[];
}

// held or sold seats
export async function findOwnedSeats(db: Transaction, where: Prisma.BookingSeatWhereInput, now: Date) {
  const owned = await db.bookingSeat.findMany({
    where: { ...where, active: true, booking: { OR: [{ status: 'PAID' }, { expiresAt: { gt: now } }] } },
    select: { seatId: true, soldAt: true },
  });
  return owned.map((seat) => ({ id: seat.seatId, status: seat.soldAt ? ('SOLD' as const) : ('HELD' as const) }));
}

@Injectable()
export class SeatUpdatesService {
  private readonly logger = new Logger(SeatUpdatesService.name);

  constructor(private readonly redis: RedisService) {}

  // save new seat version
  async record(tx: Transaction, eventId: number, seatIds: number[], now: Date): Promise<SeatUpdate> {
    const event = await tx.event.update({
      where: { id: eventId },
      data: { seatVersion: { increment: 1 } },
      select: { seatVersion: true },
    });
    const owned = await findOwnedSeats(tx, { seatId: { in: seatIds } }, now);
    const statuses = new Map(owned.map((seat) => [seat.id, seat.status]));
    return {
      eventId,
      version: event.seatVersion,
      seats: seatIds.map((id) => ({ id, status: statuses.get(id) ?? 'AVAILABLE' })),
    };
  }

  // tell the browsers
  async publish(update: SeatUpdate): Promise<void> {
    try {
      await this.redis.client.publish(config.seatUpdatesChannel, JSON.stringify(update));
    } catch (error) {
      this.logger.error('Could not publish a seat update', error);
    }
  }
}
