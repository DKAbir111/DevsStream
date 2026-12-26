import { randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { Clock } from '../common/clock.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { lockBooking } from '../holds/seat-locks.js';

@Injectable()
export class TicketsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
  ) {}

  // safe to run twice
  async createForBooking(bookingId: number): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const now = this.clock.now();
      await lockBooking(tx, bookingId);
      const booking = await tx.booking.findUnique({
        where: { id: bookingId },
        include: { seats: { where: { active: true } } },
      });
      if (booking?.status !== 'PAID') return;

      await tx.ticket.createMany({
        data: booking.seats.map((seat) => ({ bookingSeatId: seat.id, code: newTicketCode(), createdAt: now })),
        skipDuplicates: true,
      });
      if (!booking.ticketsIssuedAt) {
        await tx.booking.update({ where: { id: bookingId }, data: { ticketsIssuedAt: now } });
      }
    });
  }

  // find paid bookings without tickets
  async createMissing(): Promise<void> {
    const bookings = await this.prisma.booking.findMany({
      where: { status: 'PAID', ticketsIssuedAt: null },
      select: { id: true },
      orderBy: { id: 'asc' },
      take: 100,
    });
    for (const booking of bookings) await this.createForBooking(booking.id);
  }
}

const newTicketCode = () => `T-${randomBytes(6).toString('hex').toUpperCase()}`;
