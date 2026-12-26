import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { UsersModule } from './users/users.module.js';
import { AuthModule } from './auth/auth.module.js';
import { CommonModule } from './common/common.module.js';
import { LiveModule } from './live/live.module.js';
import { BookingsModule } from './bookings/bookings.module.js';
import { EventsModule } from './events/events.module.js';

@Module({
  imports: [CommonModule, PrismaModule, UsersModule, AuthModule, LiveModule, EventsModule, BookingsModule],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}