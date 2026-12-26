import { io, type Socket } from 'socket.io-client';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from 'vitest';
import { HoldsService } from '../src/holds/holds.service.js';
import type { SeatUpdate } from '../src/live/seat-updates.service.js';
import { startTestApp, type TestApp, type TestUser } from './helpers/test-app.js';

let t: TestApp;
let sockets: Socket[] = [];
beforeAll(async () => {
  t = await startTestApp();
});
afterAll(() => t.app.close());
beforeEach(() => t.newEvent());
afterEach(() => {
  for (const socket of sockets) socket.disconnect();
  sockets = [];
});

function connect(user?: TestUser): Promise<Socket> {
  const socket = io(t.url, { transports: ['websocket'], forceNew: true, extraHeaders: user ? { Cookie: user.cookie } : {} });
  sockets.push(socket);
  return new Promise((resolve, reject) => {
    socket.on('connect', () => resolve(socket));
    socket.on('connect_error', reject);
  });
}
const nextUpdate = (socket: Socket) => new Promise<SeatUpdate>((resolve) => socket.once('seats', resolve));

it('sends every seat change within one second', async () => {
  const customer = await t.addUser();
  const watcher = await connect(await t.addUser());
  expect(await watcher.timeout(2000).emitWithAck('watch', t.eventId)).toEqual({ ok: true });
  const [c1, c2] = t.seats('C-1 C-2');

  const start = performance.now();
  let update = nextUpdate(watcher);
  const { body: hold } = await t.hold(customer, 'C-1 C-2');
  expect(await update).toEqual({
    eventId: t.eventId, version: 1, seats: [{ id: c1, status: 'HELD' }, { id: c2, status: 'HELD' }],
  });
  expect(performance.now() - start).toBeLessThan(1000);

  update = nextUpdate(watcher);
  t.clock.addMinutes(8);
  await t.app.get(HoldsService).expireOldHolds();
  expect(await update).toMatchObject({ version: 2, seats: [{ status: 'AVAILABLE' }, { status: 'AVAILABLE' }] });
  expect(hold.status).toBe('HELD');
});

it('TC-21: a browser that missed updates sees the gap, and one request makes its map correct', async () => {
  const user = await t.addUser();
  const watcher = await connect(user);
  await watcher.timeout(2000).emitWithAck('watch', t.eventId);
  const load = async () => (await t.request('GET', `/events/${t.eventId}/seats`, user)).body;
  const before = await load();

  watcher.disconnect();
  await t.hold(await t.addUser(), 'C-1 C-2');
  await t.buy(await t.addUser(), 'D-1 D-2');

  watcher.connect();
  await new Promise((resolve) => watcher.once('connect', () => resolve(null)));
  await watcher.timeout(2000).emitWithAck('watch', t.eventId);
  const update = nextUpdate(watcher);
  await t.hold(await t.addUser(), 'E-1 E-2');
  expect((await update).version).toBeGreaterThan(before.version + 1); // the gap

  const after = await load();
  expect(after.version).toBe((await update).version);
  const status = new Map(after.taken.map((seat: { id: number; status: string }) => [seat.id, seat.status]));
  expect(t.seats('C-1 D-1 E-1').map((id) => status.get(id))).toEqual(['HELD', 'SOLD', 'HELD']);
});

it('refuses connections without a session, and events the user may not see', async () => {
  await expect(connect()).rejects.toThrow('Please sign in first');

  await t.prisma.event.update({ where: { id: t.eventId }, data: { status: 'DRAFT' } });
  const stranger = await connect(await t.addUser());
  expect(await stranger.timeout(2000).emitWithAck('watch', t.eventId)).toEqual({ ok: false });
});
