import { afterAll, beforeAll, expect, it } from 'vitest';
import { startTestApp, type TestApp } from './helpers/test-app.js';

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp();
  await t.newEvent();
  const user = await t.addUser();
  // one second before midnight in Dhaka
  t.clock.set('2026-12-30T17:59:59Z');
  await t.buy(user, 'A-1 A-2');
  // midnight in Dhaka
  t.clock.set('2026-12-30T18:00:00Z');
  await t.buy(user, 'A-3 A-4');
  await t.buy(user, 'C-1 C-2');
});
afterAll(() => t.app.close());

const get = async (report: string) => {
  const reply = await t.request('GET', `/organizer/events/${t.eventId}/reports/${report}`, t.organizer);
  expect(reply.status).toBe(200);
  return reply.body;
};
const range = 'from=2026-12-29&to=2027-01-01';

it('uses Dhaka days and shows days with no sales', async () => {
  const days: { day: string; bookings: number }[] = await get(`daily-sales?${range}`);
  expect(days.map((day) => [day.day, day.bookings])).toEqual([
    ['2026-12-29', 0],
    ['2026-12-30', 1],
    ['2026-12-31', 2],
    ['2027-01-01', 0],
  ]);
});

it('counts sold seats per section', async () => {
  const sections: { name: string; soldSeats: number }[] = await get(`sections?${range}`);
  expect(sections.map((section) => [section.name, section.soldSeats])).toEqual([['VIP', 4], ['GOLD', 2], ['SILVER', 0]]);
});

it('pages have no missing and no repeated bookings', async () => {
  const first = await get(`bookings?${range}&limit=2`);
  const second = await get(`bookings?${range}&limit=2&cursor=${first.nextCursor}`);
  const ids = [...first.bookings, ...second.bookings].map((booking: { id: number }) => booking.id);
  expect(new Set(ids).size).toBe(3);
  expect(second.nextCursor).toBeNull();
});
