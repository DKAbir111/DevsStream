import { Body, ConflictException, Controller, Get, HttpCode, Post, Req, Res, UnauthorizedException } from '@nestjs/common';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { PrismaService } from '../prisma/prisma.service.js';
import { validate } from '../common/validate.js';
import { config } from '../config.js';
import { CurrentUser, Public } from './auth.guard.js';
import { checkPassword, hashPassword } from './password.js';
import { SESSION_COOKIE, SESSION_SECONDS, SessionService, type SessionUser } from './session.service.js';

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1).max(200),
});
const registerSchema = loginSchema.extend({
  name: z.string().trim().min(1).max(100),
  password: z.string().min(8, 'must have at least 8 characters').max(200),
});

@Controller('auth')
export class AuthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionService,
  ) {}

  // new users are customers
  @Public()
  @Post('register')
  async register(@Body() body: unknown, @Res({ passthrough: true }) response: Response) {
    const input = validate(registerSchema, body);
    // returns nothing if email exists
    const [user] = await this.prisma.user.createManyAndReturn({
      data: { email: input.email, name: input.name, passwordHash: await hashPassword(input.password), role: 'CUSTOMER' },
      select: { id: true, email: true, name: true, role: true },
      skipDuplicates: true,
    });
    if (!user) throw new ConflictException('This email already has an account');
    return this.signIn(user, response);
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(@Body() body: unknown, @Res({ passthrough: true }) response: Response) {
    const input = validate(loginSchema, body);
    const user = await this.prisma.user.findUnique({ where: { email: input.email } });
    if (!user || !(await checkPassword(input.password, user.passwordHash))) {
      throw new UnauthorizedException('Wrong email or password');
    }
    return this.signIn({ id: user.id, email: user.email, name: user.name, role: user.role }, response);
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  async logout(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    await this.sessions.remove(request.headers.cookie);
    response.clearCookie(SESSION_COOKIE);
  }

  @Get('me')
  me(@CurrentUser() user: SessionUser) {
    return user;
  }

  private async signIn(user: SessionUser, response: Response) {
    response.cookie(SESSION_COOKIE, await this.sessions.create(user), {
      httpOnly: true, // hidden from JS
      sameSite: 'lax', // blocks other sites
      secure: config.secureCookies,
      maxAge: SESSION_SECONDS * 1000,
    });
    return user;
  }
}
