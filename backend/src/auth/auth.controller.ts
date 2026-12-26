import { Controller } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { SessionService } from './session.service.js';

@Controller('auth')
export class AuthController {

constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionService,
  ) {}

}
