import { WebClient, WebClientOptions } from '@slack/web-api';
import { LogLevel } from '@slack/logger';
import { SlackCache } from './cache.js';
import { MessageSanitizer } from '../utils/sanitizer.js';

export class SlackClient {
  public client: WebClient;
  public cache: SlackCache;

  constructor(token: string, options?: { slackApiUrl?: string }) {
    // Initialize official Slack SDK with built-in rate limiting
    const clientOptions: WebClientOptions = {
      logLevel: LogLevel.WARN, // Reduce noise for local development
      retryConfig: {
        retries: 3,
        factor: 2.0
      },
      rejectRateLimitedCalls: false // SDK handles rate limits
    };

    if (options?.slackApiUrl) {
      clientOptions.slackApiUrl = options.slackApiUrl;
    }

    this.client = new WebClient(token, clientOptions);

    // Simple 5-minute cache
    this.cache = new SlackCache(300000);
  }

  async listChannels(limit = 100, cursor?: string) {
    return this.cache.getChannels(async () => {
      const result = await this.client.conversations.list({
        limit,
        cursor,
        exclude_archived: true,
        types: 'public_channel,private_channel'
      });
      return result;
    });
  }

  async postMessage(channel: string, text: string, threadTs?: string) {
    // Sanitize message
    const sanitizedText = MessageSanitizer.sanitize(text);

    const result = await this.client.chat.postMessage({
      channel,
      text: sanitizedText,
      thread_ts: threadTs
    });

    // Clear message cache after posting
    this.cache.invalidate('messages');
    return result;
  }

  async addReaction(channel: string, timestamp: string, reaction: string) {
    const result = await this.client.reactions.add({
      channel,
      timestamp,
      name: reaction
    });

    return result;
  }

  async getUsers(limit = 100, cursor?: string) {
    return this.cache.getUsers(async () => {
      return this.client.users.list({ limit, cursor });
    });
  }

  async getChannelHistory(channel: string, limit = 100) {
    return this.client.conversations.history({ channel, limit });
  }

  async getThreadReplies(channel: string, threadTs: string) {
    return this.client.conversations.replies({
      channel,
      ts: threadTs
    });
  }

  async getUserProfile(userId: string) {
    return this.client.users.profile.get({
      user: userId,
      include_labels: true
    });
  }

  // Simple cache invalidation
  invalidateCache(type?: 'channels' | 'users' | 'messages'): void {
    this.cache.invalidate(type);
  }
}