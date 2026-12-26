function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable: ${name}`);
  return value;
}

export const config = {
  databaseUrl: required('DATABASE_URL'),
  redisUrl: process.env.REDIS_URL ?? 'redis://localhost:6379',
  webhookSecret: required('PAYMENT_WEBHOOK_SECRET'),
  frontendUrl: process.env.FRONTEND_URL ?? 'http://localhost:3000',
  webhookUrl: process.env.WEBHOOK_URL ?? 'http://localhost:4000/webhooks/payment',
  seatUpdatesChannel: 'seat-updates',
  holdLimitPerMinute: 20,
  secureCookies: process.env.SECURE_COOKIES === 'true',
};
