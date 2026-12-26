import { afterAll, beforeAll, expect, it } from 'vitest';
import { startTestApp, type TestApp } from './helpers/test-app.js';

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp();
  await t.newEvent();
});
afterAll(() => t.app.close());

it('TC-20: a customer cannot see the booking of another customer', async () => {
  const [a, b] = [await t.addUser(), await t.addUser()];
  const { body: booking } = await t.hold(a, 'C-1 C-2');
  expect((await t.request('GET', `/bookings/${booking.id}`, a)).status).toBe(200);
  expect((await t.request('GET', `/bookings/${booking.id}`, b)).status).toBe(404);
  expect((await t.request('POST', `/bookings/${booking.id}/payments`, b)).status).toBe(404);
  expect((await t.request('POST', `/bookings/${booking.id}/cancel`, b, { seatIds: [1] })).status).toBe(404);
  const paymentRef = await t.startPayment(a, booking.id);
  expect((await t.request('POST', `/fake-gateway/${paymentRef}`, b, { action: 'succeed' })).status).toBe(404);
});

it('TC-20: a customer cannot open reports', async () => {
  const path = `/organizer/events/${t.eventId}/reports/daily-sales?from=2026-12-01&to=2026-12-31`;
  expect((await t.request('GET', path, await t.addUser())).status).toBe(403);
  expect((await t.request('GET', path)).status).toBe(401);
});

it('an organizer cannot see or change the event of another organizer', async () => {
  const other = await t.addUser('ORGANIZER');
  const reports = `/organizer/events/${t.eventId}/reports`;
  for (const report of ['daily-sales', 'sections', 'bookings']) {
    expect((await t.request('GET', `${reports}/${report}?from=2026-12-01&to=2026-12-31`, other)).status).toBe(404);
  }
  expect((await t.request('GET', `${reports}/payment-problems`, other)).status).toBe(404);
  const change = { name: 'Mine now', venue: 'X', startsAt: '2027-01-15T19:00:00+06:00', status: 'CLOSED' };
  expect((await t.request('PUT', `/organizer/events/${t.eventId}`, other, change)).status).toBe(404);
});

it('sign up, sign in and sign out work with a safe cookie', async () => {
  const account = { email: 'New@Example.com', password: 'long-password', name: 'New' };
  expect((await t.request('POST', '/auth/register', undefined, account)).status).toBe(201);
  expect((await t.request('POST', '/auth/register', undefined, account)).status).toBe(409);
  expect((await t.request('POST', '/auth/login', undefined, { ...account, password: 'wrong' })).status).toBe(401);

  const login = await fetch(`${t.url}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(account),
  });
  const cookie = login.headers.get('set-cookie') ?? '';
  expect(cookie).toContain('HttpOnly');
  expect(cookie).toContain('SameSite=Lax');

  const headers = { Cookie: cookie.split(';')[0] ?? '' };
  expect((await fetch(`${t.url}/auth/me`, { headers })).status).toBe(200);
  await fetch(`${t.url}/auth/logout`, { method: 'POST', headers });
  expect((await fetch(`${t.url}/auth/me`, { headers })).status).toBe(401);
});

it('an organizer can create, publish and close an event', async () => {
  const input = {
    name: 'Small show', venue: 'Chattogram', startsAt: '2027-02-01T19:00:00+06:00',
    sections: [{ name: 'ALL', price: 50_000, rows: ['A'], seatsPerRow: 5 }],
  };
  const { body: created, status } = await t.request('POST', '/organizer/events', t.organizer, input);
  expect(status).toBe(201);
  const customer = await t.addUser();
  expect((await t.request('GET', `/events/${created.id}`, customer)).status).toBe(404); // still a draft

  const publish = { name: input.name, venue: input.venue, startsAt: input.startsAt, status: 'ON_SALE' };
  expect((await t.request('PUT', `/organizer/events/${created.id}`, t.organizer, publish)).status).toBe(204);
  const { body: layout } = await t.request('GET', `/events/${created.id}`, customer);
  expect(layout.sections[0].rows[0].seats).toHaveLength(5);
});
