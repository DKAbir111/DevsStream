import { Module } from '@nestjs/common';
import { EventsModule } from '../events/events.module.js';
import { ReportsController } from './reports.controller.js';

@Module({ imports: [EventsModule], controllers: [ReportsController] })
export class ReportsModule {}
