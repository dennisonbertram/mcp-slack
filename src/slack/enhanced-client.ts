/**
 * Enhanced Slack client with user-friendly features for search, DMs, and URL parsing
 */

import { SlackClient } from './client.js';
import { TokenCounter } from '../utils/token-counter.js';

interface ChannelSearchResult {
  id: string;
  name: string;
  is_private: boolean;
  is_member: boolean;
  topic?: string;
  purpose?: string;
  member_count?: number;
}

interface UserSearchResult {
  id: string;
  username: string;
  real_name: string;
  display_name: string;
  email?: string;
  is_bot: boolean;
  is_active: boolean;
  dm_channel_id?: string;
}

interface MessageSearchResult {
  channel_id: string;
  channel_name?: string;
  user_id: string;
  username?: string;
  text: string;
  timestamp: string;
  permalink?: string;
}

export class EnhancedSlackClient extends SlackClient {
  private userDMChannelCache: Map<string, string> = new Map();

  /**
   * Search for channels by name or topic (fuzzy matching)
   */
  async searchChannels(query: string): Promise<{
    channels: ChannelSearchResult[];
    truncated: boolean;
  }> {
    // Get all channels (public and private where bot is member)
    const result = await this.client.conversations.list({
      limit: 1000,
      exclude_archived: true,
      types: 'public_channel,private_channel'
    });

    if (!result.ok || !result.channels) {
      return { channels: [], truncated: false };
    }

    // Filter channels based on query (case-insensitive fuzzy match)
    const queryLower = query.toLowerCase();
    const matches = result.channels
      .filter(channel => {
        const name = channel.name?.toLowerCase() || '';
        const topic = channel.topic?.value?.toLowerCase() || '';
        const purpose = channel.purpose?.value?.toLowerCase() || '';

        return name.includes(queryLower) ||
               topic.includes(queryLower) ||
               purpose.includes(queryLower);
      })
      .map(channel => ({
        id: channel.id!,
        name: channel.name || 'unnamed',
        is_private: channel.is_private || false,
        is_member: channel.is_member || false,
        topic: channel.topic?.value,
        purpose: channel.purpose?.value,
        member_count: channel.num_members
      }));

    // Apply token limit safety
    const { items, truncated } = TokenCounter.truncateToFit(matches);
    return { channels: items, truncated };
  }

  /**
   * Look up a user by username, email, or display name
   */
  async lookupUser(query: string): Promise<UserSearchResult | null> {
    // First, try to get all users
    const result = await this.client.users.list({
      limit: 1000
    });

    if (!result.ok || !result.members) {
      return null;
    }

    const queryLower = query.toLowerCase();

    // Try exact matches first
    let user = result.members.find(u =>
      u.name?.toLowerCase() === queryLower ||
      u.profile?.email?.toLowerCase() === queryLower ||
      u.id === query
    );

    // If no exact match, try fuzzy match
    if (!user) {
      user = result.members.find(u => {
        const username = u.name?.toLowerCase() || '';
        const realName = u.real_name?.toLowerCase() || '';
        const displayName = u.profile?.display_name?.toLowerCase() || '';
        const email = u.profile?.email?.toLowerCase() || '';

        return username.includes(queryLower) ||
               realName.includes(queryLower) ||
               displayName.includes(queryLower) ||
               email.includes(queryLower);
      });
    }

    if (!user || !user.id) {
      return null;
    }

    // Try to get or create DM channel ID
    let dmChannelId = this.userDMChannelCache.get(user.id);
    if (!dmChannelId) {
      try {
        const dmResult = await this.client.conversations.open({
          users: user.id,
          return_im: true
        });
        if (dmResult.ok && dmResult.channel?.id) {
          dmChannelId = dmResult.channel.id;
          this.userDMChannelCache.set(user.id, dmChannelId);
        }
      } catch (e) {
        // Couldn't open DM, that's okay
      }
    }

    return {
      id: user.id,
      username: user.name || 'unknown',
      real_name: user.real_name || user.name || 'unknown',
      display_name: user.profile?.display_name || user.real_name || user.name || 'unknown',
      email: user.profile?.email,
      is_bot: user.is_bot || false,
      is_active: !user.deleted,
      dm_channel_id: dmChannelId
    };
  }

  /**
   * Search for all users matching a query
   */
  async searchUsers(query: string): Promise<{
    users: UserSearchResult[];
    truncated: boolean;
  }> {
    const result = await this.client.users.list({
      limit: 1000
    });

    if (!result.ok || !result.members) {
      return { users: [], truncated: false };
    }

    const queryLower = query.toLowerCase();

    const matches = result.members
      .filter(u => {
        const username = u.name?.toLowerCase() || '';
        const realName = u.real_name?.toLowerCase() || '';
        const displayName = u.profile?.display_name?.toLowerCase() || '';
        const email = u.profile?.email?.toLowerCase() || '';

        return username.includes(queryLower) ||
               realName.includes(queryLower) ||
               displayName.includes(queryLower) ||
               email.includes(queryLower);
      })
      .map(user => ({
        id: user.id!,
        username: user.name || 'unknown',
        real_name: user.real_name || user.name || 'unknown',
        display_name: user.profile?.display_name || user.real_name || user.name || 'unknown',
        email: user.profile?.email,
        is_bot: user.is_bot || false,
        is_active: !user.deleted,
        dm_channel_id: undefined // Don't auto-open DMs for bulk search
      }));

    const { items, truncated } = TokenCounter.truncateToFit(matches);
    return { users: items, truncated };
  }

  /**
   * Send a direct message to a user (by username, email, or ID)
   */
  async messageUser(
    userQuery: string,
    text: string
  ): Promise<{ ok: boolean; channel?: string; ts?: string; error?: string }> {
    // Look up the user
    const user = await this.lookupUser(userQuery);

    if (!user) {
      return {
        ok: false,
        error: `User not found: ${userQuery}`
      };
    }

    // Get or open DM channel
    let dmChannelId = user.dm_channel_id;
    if (!dmChannelId) {
      try {
        const dmResult = await this.client.conversations.open({
          users: user.id,
          return_im: true
        });

        if (!dmResult.ok || !dmResult.channel?.id) {
          return {
            ok: false,
            error: `Could not open DM with user ${user.username}`
          };
        }

        dmChannelId = dmResult.channel.id;
        this.userDMChannelCache.set(user.id, dmChannelId);
      } catch (error) {
        return {
          ok: false,
          error: `Failed to open DM: ${error}`
        };
      }
    }

    // Send the message
    try {
      const result = await this.postMessage(dmChannelId, text);
      return {
        ok: result.ok || false,
        channel: dmChannelId,
        ts: result.ts,
        error: result.error
      };
    } catch (error) {
      return {
        ok: false,
        error: `Failed to send message: ${error}`
      };
    }
  }

  /**
   * Parse a Slack URL to extract channel ID
   */
  parseChannelUrl(url: string): { channel_id?: string; message_ts?: string } {
    // Format: https://WORKSPACE.slack.com/archives/CHANNEL_ID/pMESSAGE_TS
    const match = url.match(/\/archives\/([A-Z0-9]+)(?:\/p(\d+))?/);

    if (match) {
      const channelId = match[1];
      const messageTs = match[2] ? `${match[2].slice(0, 10)}.${match[2].slice(10)}` : undefined;

      return {
        channel_id: channelId,
        message_ts: messageTs
      };
    }

    return {};
  }

  /**
   * Get channel info from URL or channel name/ID
   */
  async getChannelByReference(reference: string): Promise<ChannelSearchResult | null> {
    // First try to parse as URL
    const parsed = this.parseChannelUrl(reference);
    let channelId = parsed.channel_id;

    // If not a URL, check if it's already a channel ID (starts with C or G)
    if (!channelId && /^[CG][A-Z0-9]+$/.test(reference)) {
      channelId = reference;
    }

    // If we have a channel ID, get its info
    if (channelId) {
      try {
        const result = await this.client.conversations.info({
          channel: channelId
        });

        if (result.ok && result.channel) {
          return {
            id: result.channel.id!,
            name: result.channel.name || 'unnamed',
            is_private: result.channel.is_private || false,
            is_member: result.channel.is_member || false,
            topic: result.channel.topic?.value,
            purpose: result.channel.purpose?.value,
            member_count: result.channel.num_members
          };
        }
      } catch (e) {
        // Not found by ID
      }
    }

    // Otherwise, search by name
    const searchResult = await this.searchChannels(reference);
    return searchResult.channels[0] || null;
  }

  /**
   * Search messages with smart pagination
   */
  async searchMessages(
    query: string,
    options?: {
      channel?: string;
      from_user?: string;
      limit?: number;
    }
  ): Promise<{
    messages: MessageSearchResult[];
    truncated: boolean;
    error?: string;
  }> {
    try {
      // Build search query
      let searchQuery = query;
      if (options?.channel) {
        searchQuery += ` in:${options.channel}`;
      }
      if (options?.from_user) {
        searchQuery += ` from:${options.from_user}`;
      }

      // Perform search
      const result = await this.client.search.messages({
        query: searchQuery,
        count: options?.limit || 10,
        sort: 'timestamp',
        sort_dir: 'desc'
      });

      if (!result.ok || !result.messages?.matches) {
        return { messages: [], truncated: false };
      }

      // Transform results
      const messages: MessageSearchResult[] = result.messages.matches.map((match: any) => ({
        channel_id: match.channel?.id || '',
        channel_name: match.channel?.name,
        user_id: match.user || '',
        username: match.username,
        text: match.text || '',
        timestamp: match.ts || '',
        permalink: match.permalink
      }));

      // Apply token safety
      const { items, truncated } = TokenCounter.truncateToFit(messages);
      return { messages: items, truncated };
    } catch (error) {
      return {
        messages: [],
        truncated: false,
        error: `Search failed: ${error}`
      };
    }
  }

  /**
   * Get channel history with automatic token limiting
   */
  async getChannelHistorySafe(
    channel: string,
    limit: number = 10
  ): Promise<any> {
    // Calculate safe limit based on typical message size
    const safeLimit = Math.min(limit, 20);

    const response = await this.getChannelHistory(channel, safeLimit);

    // Check if response would exceed token limit
    const responseText = JSON.stringify(response);
    if (TokenCounter.wouldExceedLimit(responseText) && response.messages) {
      // Truncate messages to fit
      const { items, truncated } = TokenCounter.truncateToFit(response.messages);
      return {
        ...response,
        messages: items,
        truncated,
        original_count: response.messages.length
      };
    }

    return response;
  }
}