import { LRUCache } from 'lru-cache';

export class SlackCache {
  private channels: LRUCache<string, any>;
  private users: LRUCache<string, any>;

  constructor(ttl: number = 300000) { // 5 minutes default
    const options = { max: 100, ttl };
    this.channels = new LRUCache(options);
    this.users = new LRUCache(options);
  }

  async getChannels(fetcher: () => Promise<any>): Promise<any> {
    const key = 'all_channels';
    if (this.channels.has(key)) {
      return this.channels.get(key);
    }
    const data = await fetcher();
    this.channels.set(key, data);
    return data;
  }

  async getUsers(fetcher: () => Promise<any>): Promise<any> {
    const key = 'all_users';
    if (this.users.has(key)) {
      return this.users.get(key);
    }
    const data = await fetcher();
    this.users.set(key, data);
    return data;
  }

  invalidate(type?: 'channels' | 'users' | 'messages'): void {
    if (!type || type === 'channels') this.channels.clear();
    if (!type || type === 'users') this.users.clear();
  }
}