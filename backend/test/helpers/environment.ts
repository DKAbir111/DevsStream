// tests use their own databases, never the real one
const worker = process.env.VITEST_POOL_ID ?? '1';

const database = new URL(process.env.DATABASE_URL ?? 'postgresql://devs:local-password@localhost:5434/tickets');
database.pathname = `/tickets_test_${worker}`;
const redis = new URL(process.env.REDIS_URL ?? 'redis://localhost:6379');
redis.pathname = `/${worker}`;

process.env.DATABASE_URL = database.href;
process.env.REDIS_URL = redis.href;
process.env.PAYMENT_WEBHOOK_SECRET = 'whsec_fullstack_test';
process.env.HOLD_LIMIT_PER_MINUTE = '50';
