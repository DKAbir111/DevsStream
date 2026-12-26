// tests use their own databases, never the real one
const worker = Number(process.env.VITEST_POOL_ID ?? 1);

process.env.DATABASE_URL = `postgresql://devs:local-password@localhost:5434/tickets_test_${worker}`;
process.env.REDIS_URL = `redis://localhost:6379/${worker}`;
process.env.PAYMENT_WEBHOOK_SECRET = 'whsec_fullstack_test';
process.env.HOLD_LIMIT_PER_MINUTE = '50';
