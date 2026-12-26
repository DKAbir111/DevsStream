import { createHmac, timingSafeEqual } from 'node:crypto';

const MAX_AGE_SECONDS = 5 * 60;

// sign time + body
export function sign(timestamp: string, rawBody: Buffer | string, secret: string): string {
  return createHmac('sha256', secret).update(`${timestamp}.`).update(rawBody).digest('hex');
}

export function isValidSignature(
  timestamp: string,
  signature: string,
  rawBody: Buffer,
  secret: string,
  now: Date,
): boolean {
  if (!/^\d+$/.test(timestamp)) return false;
  const age = Math.abs(now.getTime() / 1000 - Number(timestamp));
  if (age > MAX_AGE_SECONDS) return false;

  const expected = Buffer.from(sign(timestamp, rawBody, secret));
  const received = Buffer.from(signature);
  // safe compare
  return expected.length === received.length && timingSafeEqual(expected, received);
}
