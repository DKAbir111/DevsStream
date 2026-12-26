import { randomBytes } from 'node:crypto';
import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import { Clock } from '../common/clock.js';
import { PrismaService, type Transaction } from '../prisma/prisma.service.js';
import { Queues } from '../common/queues.js';
import type { Booking, Payment, WebhookOutcome } from '../generated/prisma/client.js';
import { lockBooking, lockRowsOfSeats, releaseExpiredHolds } from '../holds/seat-locks.js';
import { SeatUpdatesService, type SeatUpdate } from '../live/seat-updates.service.js';

export const webhookSchema = z.object({
  event_id: z.string().min(1),
  type: z.enum(['payment.succeeded', 'payment.failed']),
  payment_ref: z.string().min(1),
  amount: z.number(), // in BDT
});
export type WebhookEvent = z.infer<typeof webhookSchema>;

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly queues: Queues,
    private readonly seatUpdates: SeatUpdatesService,
  ) {}

  // paying again uses the same payment
  async start(userId: number, bookingId: number): Promise<{ paymentRef: string }> {
    return this.prisma.$transaction(async (tx) => {
      const now = this.clock.now();
      await lockBooking(tx, bookingId);
      const booking = await tx.booking.findFirst({
        where: { id: bookingId, userId },
        include: { payments: { where: { status: 'PENDING' } } },
      });
      if (!booking) throw new NotFoundException('Booking not found');
      if (booking.status !== 'HELD' || booking.expiresAt <= now) {
        throw new ConflictException('This booking is not waiting for a payment');
      }
      const [pending] = booking.payments;
      if (pending) return { paymentRef: pending.paymentRef };

      const paymentRef = `PAY-${randomBytes(12).toString('hex')}`;
      await tx.payment.create({
        data: { bookingId, eventId: booking.eventId, paymentRef, amount: booking.payable, createdAt: now },
      });
      return { paymentRef };
    });
  }

  // only place that marks a booking paid
  async handleWebhook(event: WebhookEvent, rawBody: string): Promise<void> {
    const result = await this.prisma.$transaction(async (tx) => {
      const now = this.clock.now();
      const applied = await this.applyEvent(tx, event, now);
      await tx.webhookEvent.create({
        data: {
          eventId: event.event_id,
          type: event.type,
          paymentRef: event.payment_ref,
          rawBody,
          outcome: applied.outcome,
          receivedAt: now,
        },
      });
      return applied;
    });

    if (result.update) await this.seatUpdates.publish(result.update);
    if (result.paidBookingId) await this.queueTickets(result.paidBookingId);
  }

  private async applyEvent(
    tx: Transaction,
    event: WebhookEvent,
    now: Date,
  ): Promise<{ outcome: WebhookOutcome; update?: SeatUpdate; paidBookingId?: number }> {
    const found = await tx.payment.findUnique({
      where: { paymentRef: event.payment_ref },
      include: { booking: { include: { seats: true } } },
    });
    if (!found) return { outcome: 'UNKNOWN_PAYMENT' };

    const seatIds = found.booking.seats.map((seat) => seat.seatId);
    const rowIds = await lockRowsOfSeats(tx, seatIds);
    const releasedSeats = await releaseExpiredHolds(tx, rowIds, now);
    await lockBooking(tx, found.bookingId);
    // read again after lock
    const { booking, ...payment } = await tx.payment.findUniqueOrThrow({
      where: { id: found.id },
      include: { booking: true },
    });

    const outcome = (await this.wasHandled(tx, event.event_id))
      ? 'DUPLICATE'
      : await this.applyToBooking(tx, event, booking, payment, seatIds, now);

    const isPaidNow = outcome === 'APPLIED' && event.type === 'payment.succeeded';
    const changedSeats = [...new Set([...releasedSeats, ...(isPaidNow ? seatIds : [])])];
    return {
      outcome,
      update: changedSeats.length > 0 ? await this.seatUpdates.record(tx, booking.eventId, changedSeats, now) : undefined,
      paidBookingId: isPaidNow ? booking.id : undefined,
    };
  }

  private async applyToBooking(
    tx: Transaction,
    event: WebhookEvent,
    booking: Booking,
    payment: Payment,
    seatIds: number[],
    now: Date,
  ): Promise<WebhookOutcome> {
    const alreadyReceived = payment.status === 'SUCCEEDED' || payment.status === 'REFUND_DUE';
    if (alreadyReceived) return 'IGNORED'; // already paid

    if (event.type === 'payment.failed') {
      if (payment.status !== 'PENDING') return 'IGNORED';
      await tx.payment.update({ where: { id: payment.id }, data: { status: 'FAILED' } });
      return 'APPLIED'; // can try again
    }

    if (event.amount * 100 !== payment.amount) {
      const problem = `Expected ${payment.amount / 100} BDT but the gateway reported ${event.amount} BDT`;
      await tx.payment.update({ where: { id: payment.id }, data: { status: 'MISMATCH', problem } });
      return 'AMOUNT_MISMATCH';
    }

    if (booking.status === 'HELD') {
      await this.markPaid(tx, booking, payment, now);
      return 'APPLIED';
    }
    if (booking.status !== 'EXPIRED') {
      // already paid, refund
      await this.markRefundDue(tx, booking, payment, 'DUPLICATE_PAYMENT', now);
      return 'REFUND_DUE';
    }

    // paid late, are seats still free?
    const takenSeats = await tx.bookingSeat.count({ where: { seatId: { in: seatIds }, active: true } });
    if (takenSeats === 0) {
      await tx.bookingSeat.updateMany({ where: { bookingId: booking.id }, data: { active: true } });
      await this.markPaid(tx, booking, payment, now);
      return 'APPLIED';
    }
    await tx.booking.update({ where: { id: booking.id }, data: { status: 'REFUND_DUE' } });
    await this.markRefundDue(tx, booking, payment, 'LATE_PAYMENT', now);
    return 'REFUND_DUE';
  }

  private async wasHandled(tx: Transaction, eventId: string): Promise<boolean> {
    const handled = await tx.webhookEvent.count({
      where: { eventId, outcome: { notIn: ['DUPLICATE', 'UNKNOWN_PAYMENT'] } },
    });
    return handled > 0;
  }

  private async markPaid(tx: Transaction, booking: Booking, payment: Payment, now: Date) {
    await tx.payment.update({ where: { id: payment.id }, data: { status: 'SUCCEEDED', problem: null } });
    await tx.booking.update({ where: { id: booking.id }, data: { status: 'PAID', paidAt: now } });
    await tx.bookingSeat.updateMany({ where: { bookingId: booking.id }, data: { soldAt: now } });
  }

  private async markRefundDue(
    tx: Transaction,
    booking: Booking,
    payment: Payment,
    reason: 'LATE_PAYMENT' | 'DUPLICATE_PAYMENT',
    now: Date,
  ) {
    const problem =
      reason === 'LATE_PAYMENT'
        ? 'Paid after the hold expired and the seats were taken by someone else. Refund the full amount.'
        : 'This booking was already paid. Refund the full amount.';
    await tx.payment.update({ where: { id: payment.id }, data: { status: 'REFUND_DUE', problem } });
    await tx.refund.create({
      data: { bookingId: booking.id, paymentId: payment.id, reason, amount: payment.amount, createdAt: now },
    });
  }

  // worker retries if this fails
  private async queueTickets(bookingId: number) {
    try {
      await this.queues.background.add('create-tickets', { bookingId });
    } catch (error) {
      this.logger.error(`Could not queue tickets for booking ${bookingId}`, error);
    }
  }
}
