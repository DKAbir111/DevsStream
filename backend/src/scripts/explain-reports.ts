import 'reflect-metadata';

// Measures the report queries with 200,000 bookings, before and after our indexes.
// It uses a separate database, so it never touches your data. Run: npm run explain
const databaseUrl = new URL(process.env.DATABASE_URL ?? 'postgresql://devs:local-password@localhost:5434/tickets');
databaseUrl.pathname = '/tickets_test_explain';
process.env.DATABASE_URL = databaseUrl.href;
process.env.REDIS_URL ??= 'redis://localhost:6379/14';
process.env.PAYMENT_WEBHOOK_SECRET ??= 'whsec_fullstack_test';

const { NestFactory } = await import('@nestjs/core');
const { AppModule } = await import('../app.module.js');
const { PrismaService } = await import('../prisma/prisma.service.js');
const { Prisma } = await import('../generated/prisma/client.js');
const { EventsService } = await import('../events/events.service.js');
const { bookingList, dailySales, sectionSales } = await import('../reports/report-queries.js');
const { readReportIndexes, resetDatabase } = await import('./database.js');
const { generateBookings } = await import('./generate-data.js');

// Our first version. It grouped all bookings by their Dhaka day.
const dailySalesBefore = (eventId: number, from: string, to: string) => Prisma.sql`
  SELECT to_char(day, 'YYYY-MM-DD') AS day,
         COALESCE(sales.bookings, 0) AS bookings,
         COALESCE(sales.revenue, 0)  AS revenue
  FROM generate_series(${from}::date::timestamp, ${to}::date::timestamp, interval '1 day') AS day
  LEFT JOIN (
    SELECT date_trunc('day', paid_at AT TIME ZONE 'Asia/Dhaka') AS paid_day,
           count(*) AS bookings, sum(payable) AS revenue
    FROM bookings
    WHERE event_id = ${eventId} AND paid_at >= (${from}::date::timestamp AT TIME ZONE 'Asia/Dhaka') AND paid_at < ((${to}::date + 1)::timestamp AT TIME ZONE 'Asia/Dhaka')
    GROUP BY paid_day
  ) sales ON sales.paid_day = day
  ORDER BY day`;

await resetDatabase();
const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
const prisma = app.get(PrismaService);
const organizer = await prisma.user.create({
  data: { email: 'o@example.com', name: 'O', passwordHash: 'x', role: 'ORGANIZER' },
});
const eventId = await generateBookings(prisma, app.get(EventsService), organizer.id, 200_000);

const range = ['2026-10-01', '2026-12-31'] as const;
// Page 5,000 of the list, 25 bookings per page: once with OFFSET, once with our cursor.
const firstPage = bookingList(eventId, ...range, {}, 25);
const lastSeen = await prisma.booking.findFirstOrThrow({
  where: { eventId },
  orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  skip: 124_974,
});
const cursor = { createdAt: lastSeen.createdAt.toISOString(), id: lastSeen.id };

type DailySales = typeof dailySales;
const queries = (daily: DailySales) => [
  { name: 'Daily sales, 92 days', sql: daily(eventId, ...range) },
  { name: 'Daily sales, 7 days', sql: daily(eventId, '2026-12-01', '2026-12-07') },
  { name: 'Sections, 92 days', sql: sectionSales(eventId, ...range) },
  { name: 'Booking list, page 1', sql: firstPage },
  { name: 'Booking list, search by email', sql: bookingList(eventId, ...range, { email: 'load123' }, 25) },
  {
    name: 'Booking list, page 5,000 with OFFSET (not used in the app)',
    sql: { text: firstPage.text.replace('LIMIT', 'OFFSET 124975 LIMIT'), values: firstPage.values },
  },
  { name: 'Sections, 7 days', sql: sectionSales(eventId, '2026-12-01', '2026-12-07') },
  { name: 'Booking list, page 5,000 with our cursor', sql: bookingList(eventId, ...range, { before: cursor }, 25) },
];

async function measure(title: string, daily: DailySales) {
  console.log(`\n# ${title}`);
  for (const { name, sql } of queries(daily)) {
    const explain = () =>
      prisma.$queryRawUnsafe<{ 'QUERY PLAN': string }[]>(`EXPLAIN (ANALYZE, BUFFERS, COSTS OFF) ${sql.text}`, ...sql.values);
    await explain(); // the first run fills the PostgreSQL cache, so before and after are compared fairly
    const plan = (await explain()).map((row) => row['QUERY PLAN']);
    console.log(`\n## ${name}\n\n${plan.join('\n')}`);
  }
}

const indexes = await prisma.$queryRaw<{ indexname: string }[]>`
  SELECT indexname FROM pg_indexes WHERE indexname LIKE 'report\\_%'`;
for (const { indexname } of indexes) await prisma.$executeRawUnsafe(`DROP INDEX ${indexname}`);
await measure('BEFORE: without the report indexes', dailySalesBefore);

for (const statement of await readReportIndexes()) await prisma.$executeRawUnsafe(statement);
await prisma.$executeRaw`VACUUM ANALYZE`;
await measure('AFTER: with the report indexes', dailySales);

await app.close();
