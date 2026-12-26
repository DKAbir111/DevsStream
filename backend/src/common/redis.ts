import { Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { Redis } from 'ioredis';

@Injectable()
export class RedisService implements OnApplicationShutdown {
  readonly client = new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379');

  // use saved data, or load and save it
  async cached<T>(key: string, seconds: number, load: () => Promise<T>): Promise<T> {
    const saved = await this.client.get(key);
    if (saved) return JSON.parse(saved) as T;

    const value = await load();
    // same shape as cached data
    const text = JSON.stringify(value);
    await this.client.set(key, text, 'EX', seconds);
    return JSON.parse(text) as T;
  }

  onApplicationShutdown() {
    this.client.disconnect();
  }
}
