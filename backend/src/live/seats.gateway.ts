import {
  ConnectedSocket,
  MessageBody,
  type OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import { SessionService } from '../auth/session.service.js';
import { RedisService } from '../common/redis.js';
import { config } from '../config.js';
import { EventsService } from '../events/events.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { SeatUpdate } from './seat-updates.service.js';

const room = (eventId: number) => `event:${eventId}`;

@WebSocketGateway({ cors: { origin: config.frontendUrl, credentials: true } })
export class SeatsGateway implements OnGatewayInit<Server> {
  @WebSocketServer() private readonly server: Server;

  constructor(
    private readonly sessions: SessionService,
    private readonly events: EventsService,
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  async afterInit(server: Server) {
    // login needed to connect
    server.use((socket, next) => {
      this.sessions.findUser(socket.handshake.headers.cookie).then(
        (user) => {
          socket.data.user = user;
          next(user ? undefined : new Error('Please sign in first'));
        },
        () => next(new Error('Could not check the session')),
      );
    });

    // listening needs its own redis connection
    const subscriber = this.redis.client.duplicate();
    subscriber.on('message', (_channel, message) => {
      const update = JSON.parse(message) as SeatUpdate;
      server.to(room(update.eventId)).emit('seats', update);
    });
    await subscriber.subscribe(config.seatUpdatesChannel);

    // helps browsers notice a missed update
    const timer = setInterval(() => this.sendVersions().catch(() => undefined), 5000);
    server.engine.on('close', () => {
      clearInterval(timer);
      subscriber.disconnect();
    });
  }

  // browser opens a seat map
  @SubscribeMessage('watch')
  async watch(@ConnectedSocket() socket: Socket, @MessageBody() eventId: unknown) {
    try {
      const event = await this.events.findLayout(Number(eventId), socket.data.user);
      await socket.join(room(event.id));
      return { ok: true };
    } catch {
      return { ok: false };
    }
  }

  private async sendVersions() {
    const eventIds = [...this.server.sockets.adapter.rooms.keys()]
      .filter((name) => name.startsWith('event:'))
      .map((name) => Number(name.slice('event:'.length)));
    if (eventIds.length === 0) return;

    const events = await this.prisma.event.findMany({
      where: { id: { in: eventIds } },
      select: { id: true, seatVersion: true },
    });
    for (const event of events) this.server.to(room(event.id)).emit('version', event.seatVersion);
  }
}
