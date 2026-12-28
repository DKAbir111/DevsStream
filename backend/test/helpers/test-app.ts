import type { AddressInfo } from 'node:net';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { AppModule } from '../../src/app.module.js';
import { SESSION_COOKIE, SessionService, type SessionUser } from '../../src/auth/session.service.js';
import { Clock } from '../../src/common/clock.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { RedisService } from '../../src/common/redis.js';
import { EventsService } from '../../src/events/events.service.js';
import { sign } from '../../src/payments/signature.js';
import { winterConcert } from '../../src/scripts/sample-event.js';
import { resetDatabase } from '../../src/scripts/database.js';

// time moves only when a test moves it
export class FakeClock extends Clock {
  private current = new Date('2026-12-20T12:00:00+06:00');

  override now() {
    return new Date(this.current);
  }
  set(time: string) {
    this.current = new Date(time);
  }
  addMinutes(minutes: number) {
    this.current = new Date(this.current.getTime() + minutes * 60_000);
  }
}

export interface Reply {
  status: number;
  body: any;
}

export interface TestUser extends SessionUser {
  cookie: string;
}

// real app, real database, fake clock
export async function startTestApp() {
  await resetDatabase();
  const clock = new FakeClock();
  const module = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(Clock).useValue(clock).compile();
  const app = module.createNestApplication<NestExpressApplication>({ rawBody: true });

  const prisma = app.get(PrismaService);
  await app.get(RedisService).client.flushdb();
  await app.listen(0);
  const url = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;

  let userCount = 0;
  let eventId = 0;
  let seatIds = new Map<string, number>();

  async function addUser(role: SessionUser['role'] = 'CUSTOMER'): Promise<TestUser> {
    const user = await prisma.user.create({
      data: { email: `user${++userCount}@example.com`, name: 'Test user', passwordHash: 'x', role },
      select: { id: true, email: true, name: true, role: true },
    });
    return { ...user, cookie: `${SESSION_COOKIE}=${await app.get(SessionService).create(user)}` };
  }
  const organizer = await addUser('ORGANIZER');

  async function request(
    method: string,
    path: string,
    user?: TestUser,
    body?: unknown,
    headers: Record<string, string> = {},
  ): Promise<Reply> {
    const response = await fetch(url + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(user ? { Cookie: user.cookie } : {}), ...headers },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    });
    const text = await response.text();
    return { status: response.status, body: text ? JSON.parse(text) : null };
  }

  const seats = (labels: string) =>
    labels.split(' ').map((label) => {
      const id = seatIds.get(label);
      if (!id) throw new Error(`Unknown seat ${label}`);
      return id;
    });

  function hold(user: TestUser, labels: string, coupon: string | null = null, key: string = crypto.randomUUID()) {
    return request('POST', '/holds', user, { eventId, seatIds: seats(labels), coupon }, { 'Idempotency-Key': key });
  }

  function sendWebhook(event: { event_id?: string; type?: string; payment_ref: string; amount: number }) {
    const body = JSON.stringify({ event_id: crypto.randomUUID(), type: 'payment.succeeded', ...event });
    const timestamp = String(Math.floor(clock.now().getTime() / 1000));
    return request('POST', '/webhooks/payment', undefined, body, {
      'X-Timestamp': timestamp,
      'X-Signature': sign(timestamp, body, 'whsec_fullstack_test'),
    });
  }

  async function startPayment(user: TestUser, bookingId: number): Promise<string> {
    return (await request('POST', `/bookings/${bookingId}/payments`, user)).body.paymentRef;
  }

  return {
    app, prisma, clock, url, organizer, addUser, request, seats, hold, sendWebhook, startPayment,
    get eventId() {
      return eventId;
    },

    // new empty event
    async newEvent() {
      eventId = await app.get(EventsService).create(organizer.id, winterConcert);
      const all = await prisma.seat.findMany({ where: { row: { eventId } }, include: { row: true } });
      seatIds = new Map(all.map((seat) => [`${seat.row.label}-${seat.number}`, seat.id]));
    },

    // hold and pay
    async buy(user: TestUser, labels: string, coupon: string | null = null): Promise<Reply['body']> {
      const { status, body: booking } = await hold(user, labels, coupon);
      if (status !== 201) throw new Error(`Hold failed: ${JSON.stringify(booking)}`);
      const paymentRef = await startPayment(user, booking.id);
      await sendWebhook({ payment_ref: paymentRef, amount: booking.price.payable / 100 });
      return (await request('GET', `/bookings/${booking.id}`, user)).body;
    },
  };
}

export type TestApp = Awaited<ReturnType<typeof startTestApp>>;
