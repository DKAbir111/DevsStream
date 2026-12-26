import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module.js';
import { hashPassword } from '../auth/password.js';
import { EventsService } from '../events/events.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { winterConcert } from './sample-event.js';

const users = [
  { name: 'Customer One', email: 'customer@example.com', role: 'CUSTOMER' },
  { name: 'Customer Two', email: 'customer2@example.com', role: 'CUSTOMER' },
  { name: 'Organizer', email: 'organizer@example.com', role: 'ORGANIZER' },
] as const;

const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
const prisma = app.get(PrismaService);

const passwordHash = await hashPassword('password123');
for (const user of users) {
  await prisma.user.upsert({
    where: { email: user.email },
    create: { ...user, passwordHash },
    update: { role: user.role, passwordHash },
  });
}

const organizer = await prisma.user.findUniqueOrThrow({ where: { email: 'organizer@example.com' } });
// don't add the event twice
const existing = await prisma.event.findFirst({ where: { name: winterConcert.name } });
if (!existing) await app.get(EventsService).create(organizer.id, winterConcert);

console.log('Done. Password for all users: password123');
process.exit(0);
