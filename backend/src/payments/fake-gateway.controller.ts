import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { z } from 'zod';
import { CurrentUser, OnlyFor } from '../auth/auth.guard.js';
import type { SessionUser } from '../auth/session.service.js';
import { validate } from '../common/validate.js';
import { FakeGatewayService } from './fake-gateway.service.js';

const actionSchema = z.object({
  action: z.enum(['succeed', 'fail', 'succeed-twice', 'succeed-late', 'succeed-late-now']),
});

@OnlyFor('CUSTOMER')
@Controller('fake-gateway')
export class FakeGatewayController {
  constructor(private readonly gateway: FakeGatewayService) {}

  @Get(':ref')
  findPayment(@CurrentUser() user: SessionUser, @Param('ref') ref: string) {
    return this.gateway.findPayment(user.id, ref);
  }

  @Post(':ref')
  @HttpCode(202)
  async pay(@CurrentUser() user: SessionUser, @Param('ref') ref: string, @Body() body: unknown) {
    await this.gateway.pay(user.id, ref, validate(actionSchema, body).action);
  }
}
