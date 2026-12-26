function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable: ${name}`);
  return value;
}

const databaseUrl = required('DATABASE_URL');

export const config = {
  databaseUrl,
  redisUrl: process.env.REDIS_URL ?? 'redis://localhost:6379',
  webhookSecret: required('PAYMENT_WEBHOOK_SECRET'),
  frontendUrl: process.env.FRONTEND_URL ?? 'http://localhost:3000',
  webhookUrl: process.env.WEBHOOK_URL ?? 'http://localhost:4000/webhooks/payment',
  // one channel per database
  seatUpdatesChannel: `seat-updates:${new URL(databaseUrl).pathname.slice(1)}`,
  holdLimitPerMinute: Number(process.env.HOLD_LIMIT_PER_MINUTE ?? 20),
  secureCookies: process.env.SECURE_COOKIES === 'true',
};
