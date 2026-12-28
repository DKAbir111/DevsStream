import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { EventsService } from '../events/events.service.js';
import { generateBookings } from './generate-data.js';

// Adds a big event with 200,000 paid bookings to the running application.
const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
const prisma = app.get(PrismaService);
const organizer = await prisma.user.findUnique({ where: { email: 'organizer@example.com' } });
if (!organizer) throw new Error('Run "npm run seed" first');

console.log('Creating 200,000 bookings. This takes about a minute...');
const eventId = await generateBookings(prisma, app.get(EventsService), organizer.id, 200_000);
console.log(`Done. Open the organizer dashboard and choose "Big Test Event" (event ${eventId}).`);
await app.close();
