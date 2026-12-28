import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { PrismaPg } from '@prisma/adapter-pg';
import { config } from '../config.js';
import { PrismaClient } from '../generated/prisma/client.js';

const backendFolder = new URL('../../', import.meta.url);

// Runs all new files in prisma/migrations. It does nothing when the database is up to date.
export function runMigrations(): void {
  execFileSync('npx', ['prisma', 'migrate', 'deploy'], {
    cwd: backendFolder,
    env: { ...process.env, DATABASE_URL: config.databaseUrl },
  });
}

// Deletes the database in DATABASE_URL and creates it again with empty tables.
// Only for tests, "npm run answers" and "npm run explain".
export async function resetDatabase(): Promise<void> {
  const url = new URL(config.databaseUrl);
  const name = url.pathname.slice(1);
  if (!/^tickets_test_\w+$/.test(name)) throw new Error(`Refusing to delete the database "${name}"`);

  url.pathname = '/postgres';
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url.href }) });
  await prisma.$executeRawUnsafe(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  await prisma.$executeRawUnsafe(`CREATE DATABASE ${name}`);
  await prisma.$disconnect();
  runMigrations();
}

// The statements of the report index migration, for "npm run explain".
export async function readReportIndexes(): Promise<string[]> {
  const file = new URL('prisma/migrations/20261226150000_add_report_indexes/migration.sql', backendFolder);
  return (await readFile(file, 'utf8')).split(';').filter((statement) => statement.includes('CREATE INDEX'));
}
