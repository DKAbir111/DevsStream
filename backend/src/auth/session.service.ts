import { createHash, randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { parseCookie } from 'cookie';
import { RedisService } from '../common/redis.js';

export interface SessionUser {
  id: number;
  email: string;
  name: string;
  role: 'CUSTOMER' | 'ORGANIZER';
}

export const SESSION_COOKIE = 'session';
export const SESSION_SECONDS = 7 * 24 * 60 * 60;

//random token
@Injectable()
export class SessionService {
  constructor(private readonly redis: RedisService) {}

  async create(user: SessionUser): Promise<string> {
    const token = randomBytes(32).toString('hex');
    await this.redis.client.set(this.key(token), JSON.stringify(user), 'EX', SESSION_SECONDS);
    return token;
  }

  // Used by both Rest and websocket
  async findUser(cookieHeader: string | undefined): Promise<SessionUser | null> {
    const token = this.readToken(cookieHeader);
    if (!token) return null;
    const saved = await this.redis.client.get(this.key(token));
    return saved ? (JSON.parse(saved) as SessionUser) : null;
  }

  async remove(cookieHeader: string | undefined): Promise<void> {
    const token = this.readToken(cookieHeader);
    if (token) await this.redis.client.del(this.key(token));
  }

  private readToken(cookieHeader: string | undefined) {
    return parseCookie(cookieHeader ?? '')[SESSION_COOKIE];
  }

  // Only a hash is stored
  private key(token: string) {
    return `session:${createHash('sha256').update(token).digest('hex')}`;
  }
}
