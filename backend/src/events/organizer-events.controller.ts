import { Body, Controller, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import { CurrentUser, OnlyFor } from '../auth/auth.guard.js';
import type { SessionUser } from '../auth/session.service.js';
import { idSchema, validate } from '../common/validate.js';
import { newEventSchema, updateEventSchema } from './event-input.js';
import { EventsService } from './events.service.js';

@OnlyFor('ORGANIZER')
@Controller('organizer/events')
export class OrganizerEventsController {
  constructor(private readonly events: EventsService) {}

  @Get()
  findAll(@CurrentUser() user: SessionUser) {
    return this.events.findByOrganizer(user.id);
  }

  @Post()
  async create(@CurrentUser() user: SessionUser, @Body() body: unknown) {
    return { id: await this.events.create(user.id, validate(newEventSchema, body)) };
  }

  @Put(':id')
  @HttpCode(204)
  async update(@CurrentUser() user: SessionUser, @Param('id') id: string, @Body() body: unknown) {
    const eventId = validate(idSchema, id);
    await this.events.checkOwner(eventId, user.id);
    await this.events.update(eventId, validate(updateEventSchema, body));
  }
}
