import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { Clock } from '../common/clock.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { lockBooking, lockRowsOfSeats, releaseExpiredHolds } from '../holds/seat-locks.js';
import { seatLabel } from '../holds/seat-rules.js';
import { SeatUpdatesService } from '../live/seat-updates.service.js';
import { refundForSeat, refundPercent } from '../pricing/refund.js';

@Injectable()
export class BookingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly seatUpdates: SeatUpdatesService,
  ) {}

  findAll(userId: number) {
    return this.load(userId);
  }

  async findOne(userId: number, bookingId: number) {
    const [booking] = await this.load(userId, bookingId);
    if (!booking) throw new NotFoundException('Booking not found');
    return booking;
  }

  // cancel some or all seats
  async cancelSeats(userId: number, bookingId: number, bookingSeatIds: number[]): Promise<void> {
    const update = await this.prisma.$transaction(async (tx) => {
      const now = this.clock.now();
      const seats = await tx.bookingSeat.findMany({ where: { bookingId, booking: { userId } } });
      if (seats.length === 0) throw new NotFoundException('Booking not found');

      const rowIds = await lockRowsOfSeats(tx, seats.map((seat) => seat.seatId));
      const releasedSeats = await releaseExpiredHolds(tx, rowIds, now);
      await lockBooking(tx, bookingId);
      const booking = await tx.booking.findUniqueOrThrow({
        where: { id: bookingId },
        include: { event: true, seats: { where: { active: true } }, payments: { where: { status: 'SUCCEEDED' } } },
      });
      const [payment] = booking.payments;
      if (booking.status !== 'PAID' || !payment) throw new ConflictException('Only paid bookings can be cancelled');
      if (now >= booking.event.startsAt) throw new UnprocessableEntityException('This event has already started');

      const chosen = booking.seats.filter((seat) => bookingSeatIds.includes(seat.id));
      if (chosen.length !== bookingSeatIds.length) {
        throw new ConflictException('Some of these seats are already cancelled or are not in this booking');
      }

      const percent = refundPercent(booking.event.startsAt, now);
      let total = 0;
      for (const seat of chosen) {
        const refund = refundForSeat(seat.netPrice, percent);
        total += refund;
        await tx.bookingSeat.update({ where: { id: seat.id }, data: { active: false, cancelledAt: now, refund } });
      }
      await tx.refund.create({
        data: { bookingId, paymentId: payment.id, reason: 'CANCELLATION', amount: total, createdAt: now },
      });
      if (chosen.length === booking.seats.length) {
        await tx.booking.update({ where: { id: bookingId }, data: { status: 'CANCELLED' } });
      }
      const changedSeats = [...new Set([...releasedSeats, ...chosen.map((seat) => seat.seatId)])];
      return this.seatUpdates.record(tx, booking.eventId, changedSeats, now);
    });
    await this.seatUpdates.publish(update);
  }

  private async load(userId: number, bookingId?: number) {
    const now = this.clock.now();
    const bookings = await this.prisma.booking.findMany({
      where: { userId, id: bookingId },
      include: {
        event: { select: { id: true, name: true, venue: true, startsAt: true } },
        payments: { orderBy: { id: 'desc' }, take: 1 },
        seats: {
          include: { seat: { include: { row: true } }, section: true, ticket: true },
          orderBy: [{ seat: { row: { label: 'asc' } } }, { seat: { number: 'asc' } }],
        },
      },
      orderBy: { id: 'desc' },
      take: 100,
    });

    return bookings.map((booking) => {
      const isExpired = booking.status === 'HELD' && booking.expiresAt <= now;
      const percent = refundPercent(booking.event.startsAt, now);
      return {
        id: booking.id,
        status: isExpired ? 'EXPIRED' : booking.status,
        event: booking.event,
        coupon: booking.coupon,
        price: {
          gross: booking.gross,
          earlyBird: booking.earlyBird,
          subtotal: booking.subtotal,
          discount: booking.discount,
          discountCode: booking.discountCode,
          serviceFee: booking.serviceFee,
          vat: booking.vat,
          payable: booking.payable,
        },
        createdAt: booking.createdAt,
        expiresAt: booking.expiresAt,
        paidAt: booking.paidAt,
        paymentStatus: booking.payments[0]?.status ?? null,
        canCancel: booking.status === 'PAID' && now < booking.event.startsAt,
        refundPercentNow: percent,
        seats: booking.seats.map((item) => ({
          id: item.id,
          label: seatLabel({ row: item.seat.row.label, number: item.seat.number }),
          section: item.section.name,
          price: item.price,
          netPrice: item.netPrice,
          cancelled: item.cancelledAt !== null,
          refund: item.refund,
          refundNow: refundForSeat(item.netPrice, percent), // refund if cancelled now
          ticket: item.active ? (item.ticket?.code ?? null) : null,
        })),
      };
    });
  }
}
