import 'reflect-metadata';

// Prints every number used in ANSWERS.md. It runs the real services on a separate, empty
// database, so it never touches your data. Run: npm run answers
const databaseUrl = new URL(process.env.DATABASE_URL ?? 'postgresql://devs:local-password@localhost:5434/tickets');
databaseUrl.pathname = '/tickets_test_answers';
const redisUrl = new URL(process.env.REDIS_URL ?? 'redis://localhost:6379');
redisUrl.pathname = '/15';
process.env.DATABASE_URL = databaseUrl.href;
process.env.REDIS_URL = redisUrl.href;
process.env.PAYMENT_WEBHOOK_SECRET ??= 'whsec_fullstack_test';

// These read the variables above, so they are imported after them.
const { NestFactory } = await import('@nestjs/core');
const { AppModule } = await import('../app.module.js');
const { BookingsService } = await import('../bookings/bookings.service.js');
const { Clock } = await import('../common/clock.js');
const { PrismaService } = await import('../prisma/prisma.service.js');
const { EventsService } = await import('../events/events.service.js');
const { HoldsService } = await import('../holds/holds.service.js');
const { findLonelySeats } = await import('../holds/seat-rules.js');
const { PaymentsService } = await import('../payments/payments.service.js');
const { sign } = await import('../payments/signature.js');
const { dailySales, sectionSales } = await import('../reports/report-queries.js');
const { resetDatabase } = await import('./database.js');
const { winterConcert } = await import('./sample-event.js');

const taka = (poisha: number) => `${(poisha / 100).toLocaleString('en-US', { minimumFractionDigits: 2 })} BDT`;

const appendixB = [
  { name: 'B1', at: '2026-12-30T17:45:00Z', seats: 'A-1 A-2', coupon: null },
  { name: 'B2', at: '2026-12-30T18:15:00Z', seats: 'C-1 C-2 C-3 C-4', coupon: 'STAGE15' },
  { name: 'B3', at: '2026-12-31T17:59:59Z', seats: 'G-1 G-2 G-3', coupon: 'STAGE15' },
  { name: 'B4', at: '2026-12-31T18:00:00Z', seats: 'G-4 G-5 G-6', coupon: 'STAGE15' },
  { name: 'B5', at: '2027-01-09T18:00:00Z', seats: 'D-5 D-6 D-7 H-8', coupon: 'STAGE15' },
  { name: 'B6', at: '2027-01-10T06:30:00Z', seats: 'A-3 A-4 A-5 A-6 A-7 A-8', coupon: null },
];

await resetDatabase();
const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
const prisma = app.get(PrismaService);
const clock = app.get(Clock);
const bookings = app.get(BookingsService);
const holds = app.get(HoldsService);
const payments = app.get(PaymentsService);

const [organizer, customer] = await prisma.user.createManyAndReturn({
  data: [
    { email: 'o@example.com', name: 'O', passwordHash: 'x', role: 'ORGANIZER' },
    { email: 'c@example.com', name: 'C', passwordHash: 'x', role: 'CUSTOMER' },
  ],
});
const organizerId = organizer?.id ?? 0;
const customerId = customer?.id ?? 0;
const eventId = await app.get(EventsService).create(organizerId, winterConcert);

const allSeats = await prisma.seat.findMany({ include: { row: true } });
const idsOf = (labels: string) =>
  allSeats.filter((seat) => labels.split(' ').includes(`${seat.row.label}-${seat.number}`)).map((seat) => seat.id);

console.log('Q1. Booking prices');
const saved = new Map<string, Awaited<ReturnType<typeof bookings.findOne>>>();
let total = 0;
for (const { name, at, seats, coupon } of appendixB) {
  clock.now = () => new Date(at);
  const request = { eventId, seatIds: idsOf(seats), coupon };
  const quote = await holds.quote(request);
  const bookingId = await holds.create(customerId, request, name);
  const { paymentRef } = await payments.start(customerId, bookingId);
  const event = {
    event_id: `evt_${name}`, type: 'payment.succeeded' as const, payment_ref: paymentRef, amount: quote.payable / 100,
  };
  await payments.handleWebhook(event, JSON.stringify(event));
  saved.set(name, await bookings.findOne(customerId, bookingId));
  total += quote.payable;
  console.log(`  ${name}: ${taka(quote.payable)}   discount: ${quote.discountCode ?? 'none'} ${taka(quote.discount)}`);
  if (name === 'B5') {
    console.log('\nQ3. All steps of B5 (poisha)');
    const { seats: pricedSeats, ...steps } = quote;
    console.log(steps);
    console.log('  net prices:', pricedSeats.map((seat) => `${seat.row}-${seat.number} ${taka(seat.netPrice)}`).join(', '), '\n');
  }
}
console.log(`  Total: ${taka(total)}`);

console.log('\nQ2. Daily revenue');
const days = await prisma.$queryRaw<{ day: string; bookings: number; revenue: number }[]>(
  dailySales(eventId, '2026-12-30', '2027-01-10'),
);
for (const day of days) console.log(`  ${day.day}: ${taka(day.revenue)} (${day.bookings} bookings)`);
const wrongDays = await prisma.$queryRaw<{ id: number; dhaka: string; utc: string }[]>`
  SELECT id, to_char(paid_at AT TIME ZONE 'Asia/Dhaka', 'YYYY-MM-DD') AS dhaka,
         to_char(paid_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS utc
  FROM bookings WHERE (paid_at AT TIME ZONE 'Asia/Dhaka')::date <> (paid_at AT TIME ZONE 'UTC')::date ORDER BY id`;
for (const row of wrongDays) console.log(`  B${row.id}: Dhaka day ${row.dhaka}, but UTC day ${row.utc}`);

console.log('\nQ4. Refund of C-3 and C-4 from B2');
clock.now = () => new Date('2027-01-12T13:00:01Z');
const b2 = saved.get('B2');
if (!b2) throw new Error('B2 was not saved');
const cancelled = b2.seats.filter((seat) => ['C-3', 'C-4'].includes(seat.label));
await bookings.cancelSeats(customerId, b2.id, cancelled.map((seat) => seat.id));
const after = await bookings.findOne(customerId, b2.id);
for (const seat of after.seats.filter((item) => item.cancelled)) {
  console.log(`  ${seat.label}: net price ${taka(seat.netPrice)}, refund ${taka(seat.refund)} (${after.refundPercentNow}%)`);
}
console.log(`  Total refund: ${taka(after.seats.reduce((sum, seat) => sum + seat.refund, 0))}`);

console.log('\nQ5. Occupancy after the cancellation');
const sections = await prisma.$queryRaw<{ name: string; soldSeats: number; totalSeats: number; occupancy: number }[]>(
  sectionSales(eventId, '2026-12-30', '2027-01-12'),
);
for (const section of sections) {
  console.log(`  ${section.name}: ${section.soldSeats} of ${section.totalSeats} = ${section.occupancy.toFixed(2)}%`);
}

console.log('\nQ6. Row of 12 seats, customers buy one seat at a time, without our D2 rule');
const stuck = findSmallestStuckRow(12);
console.log(`  Smallest number of sold seats: ${stuck.sold}. Example: ${stuck.picture} (X = sold, _ = free)`);

console.log('\nQ7. Signature of example 2');
const body = '{"event_id":"evt_1002","type":"payment.failed","payment_ref":"PAY-1002","amount":4060}';
console.log(`  ${sign('1798700300', body, 'whsec_fullstack_test')}`);

await app.close();

// Sells one seat at a time in every possible way and stops at the first row where nobody can
// buy a single seat. Rows with fewer sold seats are always tried first.
function findSmallestStuckRow(size: number) {
  let rows = new Set(['_'.repeat(size)]);
  for (let sold = 0; sold <= size; sold++) {
    const next = new Set<string>();
    for (const picture of rows) {
      const row = [...picture].map((letter, id) => ({ id, row: 'C', number: id + 1, taken: letter === 'X' }));
      const buyable = row.filter((seat) => !seat.taken && findLonelySeats(row, new Set([seat.id]), false).length === 0);
      if (buyable.length === 0) return { sold, picture };
      for (const seat of buyable) next.add(`${picture.slice(0, seat.id)}X${picture.slice(seat.id + 1)}`);
    }
    rows = next;
  }
  throw new Error('No stuck row found');
}
