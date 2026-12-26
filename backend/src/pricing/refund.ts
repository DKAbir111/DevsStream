import { percentOf } from './money.js';

const HOUR = 60 * 60 * 1000;

// less time left = less refund
export function refundPercent(eventStartsAt: Date, now: Date): number {
  const timeLeft = eventStartsAt.getTime() - now.getTime();
  if (timeLeft >= 72 * HOUR) return 90;
  if (timeLeft >= 24 * HOUR) return 50;
  return 0;
}

// fee and VAT not refunded
export function refundForSeat(netPrice: number, percent: number): number {
  return percentOf(netPrice, percent * 100);
}
