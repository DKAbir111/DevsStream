import type { PrismaService } from '../prisma/prisma.service.js';
import type { EventsService } from '../events/events.service.js';
import { loadEventRules } from '../events/pricing-rules.js';
import { priceBooking, type SeatToPrice } from '../pricing/price-booking.js';
import { refundForSeat } from '../pricing/refund.js';
import { winterConcert } from './sample-event.js';

const CUSTOMERS = 20_000;
const CHUNK = 10_000;
const FIRST_SALE = Date.parse('2026-10-01T00:00:00+06:00');
const LAST_SALE = Date.parse('2026-12-20T00:00:00+06:00');

const rowNames = (from: number, count: number) =>
  Array.from({ length: count }, (_, index) => `R${String(from + index).padStart(4, '0')}`);

// Creates a big event with paid bookings of 1 or 2 seats. 3% of the bookings are cancelled.
// The rows are saved in big groups, with SQL. With createMany this took minutes.
export async function generateBookings(prisma: PrismaService, events: EventsService, organizerId: number, count: number) {
  const eventId = await events.create(organizerId, {
    ...winterConcert,
    name: 'Big Test Event',
    startsAt: new Date('2027-02-01T19:00:00+06:00'),
    status: 'CLOSED',
    sections: [
      { name: 'VIP', price: 350_000, rows: rowNames(1, 100), seatsPerRow: 320 },
      { name: 'GOLD', price: 225_000, rows: rowNames(101, 300), seatsPerRow: 320 },
      { name: 'SILVER', price: 127_500, rows: rowNames(401, 600), seatsPerRow: 320 },
    ],
  });
  await prisma.user.createMany({
    data: Array.from({ length: CUSTOMERS }, (_, index) => ({
      email: `load${index + 1}@example.com`, name: 'Load customer', passwordHash: 'no-login', role: 'CUSTOMER' as const,
    })),
    skipDuplicates: true,
  });
  const users = await prisma.user.findMany({
    where: { email: { startsWith: 'load' } },
    select: { id: true },
    orderBy: { id: 'asc' },
  });
  const event = await loadEventRules(prisma, eventId);
  if (!event) throw new Error('The event was not created');
  // Seats in a mixed order of rows, so every day sells seats of every section.
  const seats = await prisma.$queryRaw<SeatToPrice[]>`
    SELECT s.id, r.label AS row, s.number, c.name AS section, c.price_poisha AS price
    FROM seats s JOIN seat_rows r ON r.id = s.row_id JOIN sections c ON c.id = r.section_id
    WHERE r.event_id = ${eventId} ORDER BY r.id * 7919 % 1009, r.id, s.number`;

  let nextSeat = 0;
  for (let start = 0; start < count; start += CHUNK) {
    const bookings: object[] = [];
    const bookingSeats: object[] = [];
    for (let index = start; index < Math.min(start + CHUNK, count); index++) {
      const chosen = seats.slice(nextSeat, nextSeat + 1 + (index % 2));
      nextSeat += chosen.length;
      const at = new Date(FIRST_SALE + Math.floor(((LAST_SALE - FIRST_SALE) * index) / count));
      const price = priceBooking(chosen, event.promotions, null, at, event);
      const key = `load-${eventId}-${index}`;
      const cancelled = index % 33 === 0;

      bookings.push({
        key, at, status: cancelled ? 'CANCELLED' : 'PAID', user_id: users[(index * 7919) % users.length]?.id,
        gross: price.gross, early_bird: price.earlyBird, subtotal: price.subtotal, discount: price.discount,
        discount_code: price.discountCode, service_fee: price.serviceFee, vat: price.vat, payable: price.payable,
      });
      for (const seat of price.seats) {
        bookingSeats.push({
         key, at, seat_id: seat.id, price: seat.price, early_bird: seat.earlyBird, net_price: seat.netPrice,
         cancelled, refund: cancelled ? refundForSeat(seat.netPrice, 90) : 0,
        });
      }
    }

    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`
        INSERT INTO bookings (user_id, event_id, status, idempotency_key, request_body, gross, early_bird, subtotal,
          discount, discount_code, service_fee, vat, payable, created_at, expires_at, paid_at, tickets_issued_at)
        SELECT user_id, ${eventId}, status::"BookingStatus", key, '', gross, early_bird, subtotal, discount,
               discount_code, service_fee, vat, payable, at, at + interval '8 minutes', at, at
        FROM json_to_recordset(${JSON.stringify(bookings)}::json) AS b (
          key text, at timestamptz, status text, user_id int, gross int, early_bird int, subtotal int, discount int,
          discount_code text, service_fee int, vat int, payable int)`;
      await tx.$executeRaw`
        INSERT INTO booking_seats (booking_id, seat_id, event_id, section_id, price, early_bird, net_price, active,
          sold_at, cancelled_at, refund)
        SELECT b.id, bs.seat_id, ${eventId}, r.section_id, bs.price, bs.early_bird, bs.net_price, NOT cancelled, at,
               CASE WHEN cancelled THEN at + interval '1 day' END, refund
        FROM json_to_recordset(${JSON.stringify(bookingSeats)}::json) AS bs (
          key text, at timestamptz, seat_id int, price int, early_bird int, net_price int, cancelled boolean, refund int)
        JOIN bookings b ON b.idempotency_key = bs.key AND b.event_id = ${eventId}
        JOIN seats s ON s.id = bs.seat_id JOIN seat_rows r ON r.id = s.row_id`;
    });
  }

  await prisma.$executeRaw`
    INSERT INTO payments (booking_id, event_id, payment_ref, amount, status, created_at)
    SELECT id, event_id, 'PAY-' || idempotency_key, payable, 'SUCCEEDED', paid_at FROM bookings WHERE event_id = ${eventId}`;
  await prisma.$executeRaw`
    INSERT INTO refunds (booking_id, payment_id, reason, amount, created_at)
    SELECT p.booking_id, p.id, 'CANCELLATION', sum(bs.refund), max(bs.cancelled_at)
    FROM payments p JOIN booking_seats bs ON bs.booking_id = p.booking_id
    WHERE p.event_id = ${eventId} AND bs.cancelled_at IS NOT NULL GROUP BY p.id`;
  await prisma.$executeRaw`
    INSERT INTO tickets (booking_seat_id, code, created_at)
    SELECT id, 'T-' || upper(left(replace(gen_random_uuid()::text, '-', ''), 12)), sold_at
    FROM booking_seats WHERE event_id = ${eventId}`;
  // Gives PostgreSQL fresh statistics, which autovacuum would do a little later by itself.
  await prisma.$executeRaw`VACUUM ANALYZE`;
  // Finishes writing the new rows to disk, so this does not slow down the first reports.
  await prisma.$executeRaw`CHECKPOINT`;
  return eventId;
}
