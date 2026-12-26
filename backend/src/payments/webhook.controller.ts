import {
  BadRequestException,
  Controller,
  Headers,
  HttpCode,
  Logger,
  Post,
  type RawBodyRequest,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import { Public } from '../auth/auth.guard.js';
import { Clock } from '../common/clock.js';
import { validate } from '../common/validate.js';
import { config } from '../config.js';
import { PaymentsService, webhookSchema } from './payments.service.js';
import { isValidSignature } from './signature.js';

@Controller('webhooks')
export class WebhookController {
  private readonly logger = new Logger(WebhookController.name);

  constructor(
    private readonly payments: PaymentsService,
    private readonly clock: Clock,
  ) {}

  // gateway has no login
  @Public()
  @Post('payment')
  @HttpCode(200)
  async receive(
    @Req() request: RawBodyRequest<Request>,
    @Headers('x-timestamp') timestamp = '',
    @Headers('x-signature') signature = '',
  ) {
    const rawBody = request.rawBody;
    if (!rawBody) throw new BadRequestException('The body is empty');
    if (!isValidSignature(timestamp, signature, rawBody, config.webhookSecret, this.clock.now())) {
      this.logger.warn('Rejected a webhook with a wrong signature or an old timestamp');
      throw new UnauthorizedException('Invalid signature');
    }

    await this.payments.handleWebhook(validate(webhookSchema, request.body), rawBody.toString());
    return { received: true };
  }
}
