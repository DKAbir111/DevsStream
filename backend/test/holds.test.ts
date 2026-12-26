import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { startTestApp, type TestApp } from './helpers/test-app.js';

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp();
});
afterAll(() => t.app.close());
beforeEach(async () => {
  await t.newEvent();
  t.clock.set('2026-12-20T12:00:00+06:00');
});

const statuses = (replies: { status: number }[]) => replies.map((reply) => reply.status).sort();

describe('booking rules', () => {
  it('TC-01: blocks 7 seats', async () => {
    const reply = await t.hold(await t.addUser(), 'C-1 C-2 C-3 C-4 C-5 C-6 C-7');
    expect(reply.status).toBe(422);
    expect(reply.body.violations[0].rule).toBe('MAX_SEATS');
  });

  it('TC-02: blocks a request that leaves C-5 alone', async () => {
    const user = await t.addUser();
    await t.buy(user, 'C-1 C-2 C-3 C-4');

    const blocked = await t.hold(user, 'C-6 C-7');
    expect(blocked.status).toBe(422);
    expect(blocked.body.violations).toMatchObject([{ rule: 'LONELY_SEAT', seats: ['C-5'] }]);
    expect((await t.hold(user, 'C-5 C-6')).status).toBe(201);
  });

  it('TC-03: returns both lonely seats together', async () => {
    const reply = await t.hold(await t.addUser(), 'D-2 D-3 D-5');
    expect(reply.status).toBe(422);
    expect(reply.body.violations).toMatchObject([
      { rule: 'LONELY_SEAT', seats: ['D-1'] },
      { rule: 'LONELY_SEAT', seats: ['D-4'] },
    ]);
  });

  it('TC-04: allows a seat that was already alone', async () => {
    const user = await t.addUser();
    const booking = await t.buy(user, 'F-1 F-2 F-3');
    const f2 = booking.seats.find((seat: { label: string }) => seat.label === 'F-2');
    await t.request('POST', `/bookings/${booking.id}/cancel`, user, { seatIds: [f2.id] });

    expect((await t.hold(user, 'F-2')).status).toBe(201);
  });

  it('reserves nothing when one seat is unavailable, and names that seat', async () => {
    await t.hold(await t.addUser(), 'C-1 C-2');
    const reply = await t.hold(await t.addUser(), 'C-2 C-3 C-4');
    expect(reply.status).toBe(409);
    expect(reply.body.unavailableSeats.map((seat: { label: string }) => seat.label)).toEqual(['C-2']);
    expect((await t.hold(await t.addUser(), 'C-3 C-4')).status).toBe(201);
  });

  it('refuses seats of another event', async () => {
    const otherSeats = t.seats('C-1');
    await t.newEvent();
    const body = { eventId: t.eventId, seatIds: [...otherSeats, ...t.seats('C-1')] };
    const reply = await t.request('POST', '/holds', await t.addUser(), body, { 'Idempotency-Key': 'other-event' });
    expect(reply.status).toBe(422);
  });

  it('limits how often one account can create holds', async () => {
    const user = await t.addUser();
    const replies = [];
    for (let i = 0; i < 51; i++) replies.push(await t.hold(user, 'C-1 C-2'));
    expect(replies.at(49)?.status).toBe(409);
    expect(replies.at(50)?.status).toBe(429);
  });
});

describe('customers at the same time (real parallel connections)', () => {
  it('TC-05: only one of 50 customers gets the seats', async () => {
    const users = await Promise.all(Array.from({ length: 50 }, () => t.addUser()));
    const replies = await Promise.all(users.map((user) => t.hold(user, 'C-1 C-2')));

    expect(replies.filter((reply) => reply.status === 201)).toHaveLength(1);
    const losers = replies.filter((reply) => reply.status === 409);
    expect(losers).toHaveLength(49);
    for (const loser of losers) {
      expect(loser.body.unavailableSeats.map((seat: { label: string }) => seat.label)).toEqual(['C-1', 'C-2']);
    }
  });

  it('TC-06: never leaves E-3 alone, 20 times', async () => {
    const [a, b] = [await t.addUser(), await t.addUser()];
    for (let round = 0; round < 20; round++) {
      await t.newEvent();
      const replies = await Promise.all([t.hold(a, 'E-1 E-2'), t.hold(b, 'E-4 E-5')]);
      expect(statuses(replies)).toEqual([201, 422]);
    }
  });

  it('TC-07: the same seats in another order cause no deadlock, 20 times', async () => {
    const [a, b] = [await t.addUser(), await t.addUser()];
    for (let round = 0; round < 20; round++) {
      await t.newEvent();
      const replies = await Promise.all([t.hold(a, 'C-1 C-2 C-3'), t.hold(b, 'C-3 C-1 C-2')]);
      expect(statuses(replies)).toEqual([201, 409]);
    }
  });

  it('causes no deadlock when requests use several rows in another order', async () => {
    const [a, b] = [await t.addUser(), await t.addUser()];
    for (let round = 0; round < 20; round++) {
      await t.newEvent();
      const replies = await Promise.all([t.hold(a, 'C-1 D-1 E-1'), t.hold(b, 'E-1 D-1 C-1')]);
      expect(statuses(replies)).toEqual([201, 409]);
    }
  });

  it('the database itself refuses a second owner of a seat', async () => {
    await t.hold(await t.addUser(), 'C-1 C-2');
    const { id: _, ...seat } = await t.prisma.bookingSeat.findFirstOrThrow({
      where: { seatId: { in: t.seats('C-1') }, active: true },
    });
    const otherBooking = await t.prisma.booking.findFirstOrThrow({ where: { id: { not: seat.bookingId } } });
    const secondOwner = t.prisma.bookingSeat.create({ data: { ...seat, bookingId: otherBooking.id } });
    await expect(secondOwner).rejects.toThrow('one_active_owner_per_seat');
  });
});

describe('expired and repeated holds', () => {
  it('TC-14: expired seats are free immediately, with no worker running', async () => {
    const user = await t.addUser();
    const { body: first } = await t.hold(user, 'C-1 C-2');

    t.clock.addMinutes(7.99);
    expect((await t.hold(await t.addUser(), 'C-1 C-2')).status).toBe(409);
    t.clock.addMinutes(0.01);
    expect((await t.hold(await t.addUser(), 'C-1 C-2')).status).toBe(201);
    expect((await t.request('GET', `/bookings/${first.id}`, user)).body.status).toBe('EXPIRED');
  });

  it('TC-15: the same Idempotency-Key gives the same hold', async () => {
    const user = await t.addUser();
    const [first, second] = await Promise.all([t.hold(user, 'C-1 C-2', null, 'click'), t.hold(user, 'C-2 C-1', null, 'click')]);
    expect(first.status).toBe(201);
    expect(second).toEqual(first);
    expect(await t.prisma.booking.count({ where: { userId: user.id } })).toBe(1);

    expect((await t.hold(user, 'C-3 C-4', null, 'click')).status).toBe(422);
  });

  it('needs an Idempotency-Key', async () => {
    const body = { eventId: t.eventId, seatIds: t.seats('C-1') };
    expect((await t.request('POST', '/holds', await t.addUser(), body)).status).toBe(400);
  });

  it('the customer can give the seats back early', async () => {
    const user = await t.addUser();
    const { body: hold } = await t.hold(user, 'C-1 C-2');
    expect((await t.request('DELETE', `/holds/${hold.id}`, await t.addUser())).status).toBe(404);
    expect((await t.request('DELETE', `/holds/${hold.id}`, user)).status).toBe(204);
    expect((await t.hold(await t.addUser(), 'C-1 C-2')).status).toBe(201);
  });
});
