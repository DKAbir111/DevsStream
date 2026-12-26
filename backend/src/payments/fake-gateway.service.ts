import { randomBytes } from 'node:crypto';
import { Injectable, NotFoundException } from '@nestjs/common';
import { Clock } from '../common/clock.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { Queues } from '../common/queues.js';
import { config } from '../config.js';
import { sign } from './signature.js';

export type GatewayAction = 'succeed' | 'fail' | 'succeed-twice' | 'succeed-late' | 'succeed-late-now';

const NINE_MINUTES = 9 * 60 * 1000;

@Injectable()
// pretend payment company
export class FakeGatewayService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly queues: Queues,
  ) {}

  async findPayment(userId: number, paymentRef: string) {
    const payment = await this.prisma.payment.findFirst({
      where: { paymentRef, booking: { userId } },
      select: { bookingId: true, amount: true, status: true },
    });
    if (!payment) throw new NotFoundException('Payment not found');
    return payment;
  }

  async pay(userId: number, paymentRef: string, action: GatewayAction): Promise<void> {
    const payment = await this.findPayment(userId, paymentRef);
    const body = JSON.stringify({
      event_id: `evt_${randomBytes(8).toString('hex')}`,
      type: action === 'fail' ? 'payment.failed' : 'payment.succeeded',
      payment_ref: paymentRef,
      amount: payment.amount / 100,
    });

    // end the hold now (for testing)
    if (action === 'succeed-late-now') {
      const now = this.clock.now();
      await this.prisma.booking.updateMany({
        where: { id: payment.bookingId, status: 'HELD', expiresAt: { gt: now } },
        data: { expiresAt: now },
      });
    }

    await this.queueWebhook(body, action === 'succeed-late' ? NINE_MINUTES : 0);
    if (action === 'succeed-twice') await this.queueWebhook(body, 0);
  }

  // retry 5 times
  private async queueWebhook(body: string, delay: number) {
    await this.queues.gateway.add('send-webhook', { body }, {
      delay,
      attempts: 6,
      backoff: { type: 'exponential', delay: 1000 },
    });
  }

  // send signed webhook
  async sendWebhook(body: string): Promise<void> {
    const timestamp = String(Math.floor(this.clock.now().getTime() / 1000));
    const response = await fetch(config.webhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Timestamp': timestamp,
        'X-Signature': sign(timestamp, body, config.webhookSecret),
      },
      body,
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`The webhook answered HTTP ${response.status}`);
  }
}
