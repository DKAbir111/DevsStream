import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { BookingsService } from '../src/bookings/bookings.service.js';
import { Queues } from '../src/common/queues.js';
import { PaymentsService } from '../src/payments/payments.service.js';
import { sign } from '../src/payments/signature.js';
import { TicketsService } from '../src/tickets/tickets.service.js';
import { startTestApp, type TestApp, type TestUser } from './helpers/test-app.js';

let t: TestApp;
let user: TestUser;
beforeAll(async () => {
  t = await startTestApp();
});
afterAll(() => t.app.close());
beforeEach(async () => {
  await t.newEvent();
  t.clock.set('2026-12-31T23:59:59+06:00');
  user = await t.addUser();
});

async function holdAndStart(owner: TestUser, labels: string, coupon: string | null = null) {
  const { body: booking } = await t.hold(owner, labels, coupon);
  const paymentRef = await t.startPayment(owner, booking.id);
  return { booking, paymentRef, amount: booking.price.payable / 100 };
}
const load = async (owner: TestUser, id: number) => (await t.request('GET', `/bookings/${id}`, owner)).body;
const outcomes = async (paymentRef: string) =>
  (await t.prisma.webhookEvent.findMany({ where: { paymentRef }, orderBy: { id: 'asc' } })).map((row) => row.outcome);
const issueTickets = (bookingId: number) => t.app.get(TicketsService).createForBooking(bookingId);
const countTickets = (bookingId: number) => t.prisma.ticket.count({ where: { bookingSeat: { bookingId } } });

describe('refunds', () => {
  it.each([
    ['2027-01-12T19:00:00+06:00', 256_315],
    ['2027-01-12T19:00:01+06:00', 142_398],
    ['2027-01-14T19:00:01+06:00', 0],
  ])('TC-13: cancelling C-1 and G-3 at %s refunds %i poisha', async (time, expected) => {
    const booking = await t.buy(user, 'C-1 C-2 G-1 G-2 G-3', 'STAGE15');
    const chosen = booking.seats.filter((seat: { label: string }) => ['C-1', 'G-3'].includes(seat.label));

    t.clock.set(time);
    const reply = await t.request('POST', `/bookings/${booking.id}/cancel`, user, {
      seatIds: chosen.map((seat: { id: number }) => seat.id),
    });
    expect(reply.status).toBe(200);
    expect(reply.body.status).toBe('PAID');
    expect(reply.body.seats.reduce((sum: number, seat: { refund: number }) => sum + seat.refund, 0)).toBe(expected);
    expect((await t.hold(await t.addUser(), 'C-1')).status).toBe(201); // free again
  });

  it('refunds a seat only once when the customer cancels twice at the same time', async () => {
    const booking = await t.buy(user, 'A-1 A-2');
    const seatIds = booking.seats.map((seat: { id: number }) => seat.id);
    const cancel = () => t.app.get(BookingsService).cancelSeats(user.id, booking.id, seatIds);
    const results = await Promise.allSettled([cancel(), cancel()]);

    expect(results.map((result) => result.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(await t.prisma.refund.count({ where: { bookingId: booking.id } })).toBe(1);
    expect((await load(user, booking.id)).status).toBe('CANCELLED');
  });
});

describe('webhooks', () => {
  it('TC-16: three identical webhooks at the same time count once', async () => {
    const { booking, paymentRef, amount } = await holdAndStart(user, 'C-1 C-2');
    const event = { event_id: 'evt_same', payment_ref: paymentRef, amount };
    const replies = await Promise.all([1, 2, 3].map(() => t.sendWebhook(event)));
    expect(replies.map((reply) => reply.status)).toEqual([200, 200, 200]);
    expect((await outcomes(paymentRef)).sort()).toEqual(['APPLIED', 'DUPLICATE', 'DUPLICATE']);

    await Promise.all([1, 2, 3].map(() => issueTickets(booking.id)));
    expect(await countTickets(booking.id)).toBe(2);
    expect((await load(user, booking.id)).status).toBe('PAID');
  });

  it('TC-17: a late "failed" webhook does not undo a success', async () => {
    const { booking, paymentRef, amount } = await holdAndStart(user, 'C-1 C-2');
    await t.sendWebhook({ payment_ref: paymentRef, amount });
    await t.sendWebhook({ payment_ref: paymentRef, amount, type: 'payment.failed' });
    expect(await load(user, booking.id)).toMatchObject({ status: 'PAID', paymentStatus: 'SUCCEEDED' });
    expect(await outcomes(paymentRef)).toEqual(['APPLIED', 'IGNORED']);
  });

  it('a success that arrives after the "failed" webhook still counts', async () => {
    const { booking, paymentRef, amount } = await holdAndStart(user, 'C-1 C-2');
    await t.sendWebhook({ payment_ref: paymentRef, amount, type: 'payment.failed' });
    expect((await load(user, booking.id)).status).toBe('HELD');
    await t.sendWebhook({ payment_ref: paymentRef, amount });
    expect((await load(user, booking.id)).status).toBe('PAID');
  });

  it('TC-18: a late payment does not take seats from the new owner', async () => {
    const { booking, paymentRef, amount } = await holdAndStart(user, 'C-1 C-2');
    t.clock.addMinutes(9);
    const newOwner = await t.addUser();
    const newBooking = await t.buy(newOwner, 'C-1 C-2');
    await t.sendWebhook({ payment_ref: paymentRef, amount });

    expect((await load(newOwner, newBooking.id)).status).toBe('PAID');
    expect(await load(user, booking.id)).toMatchObject({ status: 'REFUND_DUE', paymentStatus: 'REFUND_DUE' });
    const refunds = await t.prisma.refund.findMany({
      where: { bookingId: booking.id },
      select: { reason: true, amount: true },
    });
    expect(refunds).toEqual([{ reason: 'LATE_PAYMENT', amount: booking.price.payable }]);
  });

  it('D3: a late payment gets the seats back when they are still free', async () => {
    const { booking, paymentRef, amount } = await holdAndStart(user, 'C-1 C-2');
    t.clock.addMinutes(9);
    await t.sendWebhook({ payment_ref: paymentRef, amount });
    expect((await load(user, booking.id)).status).toBe('PAID');
    expect((await t.hold(await t.addUser(), 'C-1 C-2')).status).toBe(409);
  });

  it('TC-19: a changed body or an old timestamp changes nothing', async () => {
    const { booking, paymentRef, amount } = await holdAndStart(user, 'C-1 C-2');
    const body = JSON.stringify({ event_id: 'evt_bad', type: 'payment.succeeded', payment_ref: paymentRef, amount });
    const now = Math.floor(t.clock.now().getTime() / 1000);
    const send = (timestamp: number, sentBody: string) =>
      t.request('POST', '/webhooks/payment', undefined, sentBody, {
        'X-Timestamp': String(timestamp),
        'X-Signature': sign(String(timestamp), body, 'whsec_fullstack_test'),
      });

    expect((await send(now, body.replace('evt_bad', 'evt_bae'))).status).toBe(401);
    expect((await send(now - 6 * 60, body)).status).toBe(401);
    expect(await load(user, booking.id)).toMatchObject({ status: 'HELD', paymentStatus: 'PENDING' });
    expect(await outcomes(paymentRef)).toEqual([]);
  });

  it('a wrong amount is not accepted, and the organizer sees why', async () => {
    const { booking, paymentRef, amount } = await holdAndStart(user, 'C-1 C-2');
    await t.sendWebhook({ payment_ref: paymentRef, amount: amount - 1 });
    expect((await load(user, booking.id)).status).toBe('HELD');

    const { body } = await t.request('GET', `/organizer/events/${t.eventId}/reports/payment-problems`, t.organizer);
    expect(body).toMatchObject([{ bookingId: booking.id, status: 'MISMATCH', email: user.email }]);
    expect(body[0].problem).toContain('Expected');
  });

  it('C3: tickets are created even when the ticket job was lost', async () => {
    const { booking, paymentRef, amount } = await holdAndStart(user, 'C-1 C-2');
    await t.app.get(Queues).background.obliterate({ force: true });
    await t.sendWebhook({ payment_ref: paymentRef, amount });
    await t.app.get(Queues).background.obliterate({ force: true }); // the job is gone
    expect(await countTickets(booking.id)).toBe(0);

    await t.app.get(TicketsService).createMissing();
    expect(await countTickets(booking.id)).toBe(2);
  });

  it('the database keeps webhook history and refuses wrong status changes', async () => {
    const booking = await t.buy(user, 'C-1 C-2');
    await expect(t.prisma.webhookEvent.deleteMany()).rejects.toThrow('cannot be changed or deleted');
    await expect(t.prisma.booking.update({ where: { id: booking.id }, data: { status: 'HELD' } })).rejects.toThrow(
      'cannot change from PAID to HELD',
    );
  });

  it('causes no deadlock when holds, payments and cancellations of the same rows run together', async () => {
    const users = await Promise.all(Array.from({ length: 6 }, () => t.addUser()));
    const payments = t.app.get(PaymentsService);
    for (let round = 0; round < 10; round++) {
      await t.newEvent();
      const paid = await t.buy(users[0] as TestUser, 'C-1 D-1');
      const late = await holdAndStart(users[1] as TestUser, 'C-2 D-2');
      t.clock.addMinutes(9);
      const event = { event_id: `evt_${round}`, type: 'payment.succeeded' as const, payment_ref: late.paymentRef, amount: late.amount };
      const results = await Promise.allSettled([
        payments.handleWebhook(event, 'x'),
        t.request('POST', `/bookings/${paid.id}/cancel`, users[0], { seatIds: paid.seats.map((seat: { id: number }) => seat.id) }),
        ...users.slice(2).map((other, index) => t.hold(other, index % 2 ? 'C-2 D-2' : 'D-2 C-2')),
      ]);
      for (const result of results) {
        expect(result.status).toBe('fulfilled');
        if (result.status === 'fulfilled' && result.value) expect(result.value.status).toBeLessThan(500);
      }
    }
  });
});
