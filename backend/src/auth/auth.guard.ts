import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { SessionService, type SessionUser } from './session.service.js';

type RequestWithUser = Request & { user: SessionUser };

// no login needed
export const Public = () => SetMetadata('public', true);
// only for this role
export const OnlyFor = (role: SessionUser['role']) => SetMetadata('role', role);
// get logged in user
export const CurrentUser = createParamDecorator(
  (_: unknown, context: ExecutionContext) => context.switchToHttp().getRequest<RequestWithUser>().user,
);

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly sessions: SessionService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    // skip websockets
    if (context.getType() !== 'http') return true;

    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>('public', targets)) return true;

    const request = context.switchToHttp().getRequest<RequestWithUser>();
    const user = await this.sessions.findUser(request.headers.cookie);
    if (!user) throw new UnauthorizedException('Please sign in first');
    request.user = user;

    const role = this.reflector.getAllAndOverride<string>('role', targets);
    if (role && role !== user.role) {
      throw new ForbiddenException(`Please sign in with ${role === 'CUSTOMER' ? 'a customer' : 'an organizer'} account to do this`);
    }
    return true;
  }
}
