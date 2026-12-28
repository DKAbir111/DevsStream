import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { EventsService } from '../src/events/events.service.js';
import { generateBookings } from '../src/scripts/generate-data.js';
import { startTestApp, type TestApp } from './helpers/test-app.js';

let t: TestApp;
let bigEventId: number;
beforeAll(async () => {
  t = await startTestApp();
  bigEventId = await generateBookings(t.prisma, t.app.get(EventsService), t.organizer.id, 200_000);
});
afterAll(() => t.app.close());

const get = async (report: string, eventId = bigEventId) => {
  const reply = await t.request('GET', `/organizer/events/${eventId}/reports/${report}`, t.organizer);
  expect(reply.status).toBe(200);
  return reply.body;
};
const range = 'from=2026-10-01&to=2026-12-31';

describe('TC-22: reports with 200,000 bookings', () => {
  it.each([
    ['daily sales', `daily-sales?${range}`],
    ['sections', `sections?${range}`],
    ['booking list', `bookings?${range}&limit=100`],
    ['booking list, search by email', `bookings?${range}&email=load123`],
    ['booking list, search that finds nobody', `bookings?${range}&email=nobody`],
    ['booking list, search that finds everybody', `bookings?${range}&email=example`],
    ['booking list, filter by status', `bookings?${range}&status=CANCELLED`],
    ['booking list, status with no bookings', `bookings?${range}&status=REFUND_DUE`],
    ['booking list, last pages', `bookings?${range}&cursor=2026-10-01T01:00:00.000Z_1000000`],
    ['payment problems', 'payment-problems'],
  ])('%s answers in less than 300 ms, every time', async (name, report) => {
    const times: number[] = [];
    for (let i = 0; i < 5; i++) {
      const start = performance.now();
      await get(report);
      times.push(performance.now() - start);
    }
    console.log(`${name}: slowest of 5 = ${Math.max(...times).toFixed(0)} ms`);
    expect(Math.max(...times)).toBeLessThan(300);
  });

  it('uses the same number of SQL queries for 10 rows and 100 rows', async () => {
    const countQueries = async (limit: number) => {
      const before = t.prisma.queryCount;
      expect((await get(`bookings?${range}&limit=${limit}`)).bookings).toHaveLength(limit);
      return t.prisma.queryCount - before;
    };
    expect(await countQueries(10)).toBe(2); // one checks the owner, one loads the list
    expect(await countQueries(100)).toBe(2);
  });

  it('the pages have no missing and no repeated bookings', async () => {
    const seen = new Set<number>();
    let cursor = '';
    for (let page = 0; page < 10; page++) {
      const body = await get(`bookings?${range}&limit=50${cursor}`);
      for (const booking of body.bookings) seen.add(booking.id);
      cursor = `&cursor=${body.nextCursor}`;
    }
    expect(seen.size).toBe(500);
  });

  it('counts every booking and seat', async () => {
    const days: { bookings: number }[] = await get(`daily-sales?${range}`);
    expect(days.reduce((sum, day) => sum + day.bookings, 0)).toBe(200_000);
    const realSeats = await t.prisma.bookingSeat.count({ where: { eventId: bigEventId, active: true } });
    const sections: { soldSeats: number }[] = await get(`sections?${range}`);
    expect(sections.reduce((sum, section) => sum + section.soldSeats, 0)).toBe(realSeats);
  });
});
