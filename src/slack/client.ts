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

      // Transform to include human-readable channel info
      if (result.ok && result.channels) {
        const transformedChannels = result.channels.map(channel => ({
          id: channel.id,
          name: channel.name,
          is_private: channel.is_private || false,
          is_channel: channel.is_channel || false,
          topic: channel.topic?.value || '',
          purpose: channel.purpose?.value || '',
          member_count: channel.num_members || 0,
          is_member: channel.is_member || false
        }));

        return {
          ...result,
          channels: transformedChannels
        };
      }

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
      const response = await this.client.users.list({ limit, cursor });

      // Transform to include human-readable names
      if (response.ok && response.members) {
        const transformedMembers = response.members.map(user => ({
          id: user.id,
          username: user.name,
          real_name: user.real_name || user.name,
          display_name: user.profile?.display_name || user.real_name || user.name,
          email: user.profile?.email,
          is_bot: user.is_bot,
          is_active: !user.deleted,
          title: user.profile?.title,
          status: user.profile?.status_text
        }));

        return {
          ...response,
          members: transformedMembers
        };
      }

      return response;
    });
  }

  async getChannelHistory(channel: string, limit = 100) {
    const response = await this.client.conversations.history({ channel, limit });

    // Get user details for all message authors
    if (response.ok && response.messages) {
      const userIds = [...new Set(response.messages.map(m => m.user).filter(Boolean))];
      const userDetails = new Map();

      // Fetch user details in parallel
      await Promise.all(userIds.map(async (userId) => {
        try {
          const userInfo = await this.client.users.info({ user: userId as string });
          if (userInfo.ok && userInfo.user) {
            userDetails.set(userId, {
              username: userInfo.user.name,
              real_name: userInfo.user.real_name,
              display_name: userInfo.user.profile?.display_name || userInfo.user.real_name || userInfo.user.name
            });
          }
        } catch (e) {
          // Silently ignore user fetch errors
        }
      }));

      // Transform messages to include usernames
      const transformedMessages = response.messages.map(msg => ({
        ...msg,
        author: msg.user ? {
          id: msg.user,
          ...userDetails.get(msg.user) || { username: msg.user }
        } : undefined
      }));

      return {
        ...response,
        messages: transformedMessages
      };
    }

    return response;
  }

  async getThreadReplies(channel: string, threadTs: string) {
    const response = await this.client.conversations.replies({
      channel,
      ts: threadTs
    });

    // Get user details for all message authors
    if (response.ok && response.messages) {
      const userIds = [...new Set(response.messages.map(m => m.user).filter(Boolean))];
      const userDetails = new Map();

      // Fetch user details in parallel
      await Promise.all(userIds.map(async (userId) => {
        try {
          const userInfo = await this.client.users.info({ user: userId as string });
          if (userInfo.ok && userInfo.user) {
            userDetails.set(userId, {
              username: userInfo.user.name,
              real_name: userInfo.user.real_name,
              display_name: userInfo.user.profile?.display_name || userInfo.user.real_name || userInfo.user.name
            });
          }
        } catch (e) {
          // Silently ignore user fetch errors
        }
      }));

      // Transform messages to include usernames
      const transformedMessages = response.messages.map(msg => ({
        ...msg,
        author: msg.user ? {
          id: msg.user,
          ...userDetails.get(msg.user) || { username: msg.user }
        } : undefined
      }));

      return {
        ...response,
        messages: transformedMessages
      };
    }

    return response;
  }

  async getUserProfile(userId: string) {
    const profileResponse = await this.client.users.profile.get({
      user: userId,
      include_labels: true
    });

    // Also get basic user info for username
    const userResponse = await this.client.users.info({ user: userId });

    if (profileResponse.ok && userResponse.ok) {
      return {
        ...profileResponse,
        profile: {
          ...profileResponse.profile,
          username: userResponse.user?.name,
          user_id: userId,
          is_bot: userResponse.user?.is_bot,
          is_active: !userResponse.user?.deleted
        }
      };
    }

    return profileResponse;
  }

  // Simple cache invalidation
  invalidateCache(type?: 'channels' | 'users' | 'messages'): void {
    this.cache.invalidate(type);
  }
}