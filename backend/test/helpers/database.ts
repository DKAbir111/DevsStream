import { execFileSync } from 'node:child_process';
import { PrismaPg } from '@prisma/adapter-pg';
import { config } from '../../src/config.js';
import { PrismaClient } from '../../src/generated/prisma/client.js';

export async function resetDatabase() {
  const url = new URL(config.databaseUrl);
  const name = url.pathname.slice(1);
  // never delete a real database
  if (!/^tickets_test_\d+$/.test(name)) throw new Error(`Refusing to delete the database "${name}"`);

  url.pathname = '/postgres';
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url.href }) });
  await prisma.$executeRawUnsafe(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  await prisma.$executeRawUnsafe(`CREATE DATABASE ${name}`);
  await prisma.$disconnect();
  execFileSync('npx', ['prisma', 'migrate', 'deploy'], {    env: { ...process.env, DATABASE_URL: config.databaseUrl },    stdio: 'pipe',  });
}
