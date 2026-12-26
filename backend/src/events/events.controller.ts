import { Controller, Get, Param, Query } from '@nestjs/common';
import { z } from 'zod';
import { CurrentUser, Public } from '../auth/auth.guard.js';
import type { SessionUser } from '../auth/session.service.js';
import { idSchema, validate } from '../common/validate.js';
import { EventsService } from './events.service.js';

const bestSeatsSchema = z.object({ sectionId: idSchema, count: z.coerce.number().int().min(1).max(50) });

@Controller('events')
export class EventsController {
  constructor(private readonly events: EventsService) {}

  @Public()
  @Get()
  findOnSale() {
    return this.events.findOnSale();
  }

  @Get(':id')
  findLayout(@CurrentUser() user: SessionUser, @Param('id') id: string) {
    return this.events.findLayout(validate(idSchema, id), user);
  }

  @Get(':id/seats')
  async findTakenSeats(@CurrentUser() user: SessionUser, @Param('id') id: string) {
    const event = await this.events.findLayout(validate(idSchema, id), user);
    return this.events.findTakenSeats(event.id);
  }

  @Get(':id/best-seats')
  async findBestSeats(@CurrentUser() user: SessionUser, @Param('id') id: string, @Query() query: unknown) {
    const { sectionId, count } = validate(bestSeatsSchema, query);
    return { seatIds: await this.events.findBestSeats(validate(idSchema, id), sectionId, count, user) };
  }
}
