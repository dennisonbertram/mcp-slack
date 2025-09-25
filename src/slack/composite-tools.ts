import { WebClient } from '@slack/web-api';

interface UserProfile {
  id: string;
  username: string;
  real_name?: string;
  display_name?: string;
  title?: string;
  email?: string;
  is_bot?: boolean;
}

interface TransformedMessage {
  ts?: string;
  text?: string;
  author?: UserProfile;
  thread_ts?: string;
  reply_count: number;
  reactions: any[];
}

export class CompositeTools {
  constructor(private client: WebClient) {}

  /**
   * Get complete conversation context including parent message, replies, user profiles, and reactions
   */
  async getConversationContext(channelId: string, threadTs: string, includeProfiles = true): Promise<any> {
    try {
      // Get thread messages
      const threadResponse = await this.client.conversations.replies({
        channel: channelId,
        ts: threadTs
      });

      if (!threadResponse.ok || !threadResponse.messages) {
        throw new Error('Failed to fetch thread');
      }

      const messages = threadResponse.messages;
      const parentMessage = messages[0];
      const replies = messages.slice(1);

      // Collect unique user IDs
      const userIds = [...new Set(messages.map(m => m.user).filter(Boolean))];

      // Get user profiles if requested
      const userProfiles: Record<string, UserProfile> = {};
      if (includeProfiles && userIds.length > 0) {
        const profilePromises = userIds.map(async (userId) => {
          try {
            const userInfo = await this.client.users.info({ user: userId as string });
            if (userInfo.ok && userInfo.user) {
              return {
                id: userId as string,
                username: userInfo.user.name || userId as string,
                real_name: userInfo.user.real_name,
                display_name: userInfo.user.profile?.display_name || userInfo.user.real_name,
                title: userInfo.user.profile?.title,
                email: userInfo.user.profile?.email,
                is_bot: userInfo.user.is_bot
              };
            }
            return { id: userId as string, username: userId as string };
          } catch (e) {
            // Return minimal info on error
            return { id: userId as string, username: userId as string };
          }
        });

        const profiles = await Promise.all(profilePromises);
        profiles.forEach(p => {
          if (p) userProfiles[p.id] = p;
        });
      }

      // Get reactions for all messages
      const reactions: Record<string, any[]> = {};
      for (const msg of messages) {
        if (msg.reactions && msg.reactions.length > 0 && msg.ts) {
          reactions[msg.ts] = msg.reactions.map((r: any) => ({
            name: r.name,
            count: r.count,
            users: r.users
          }));
        }
      }

      // Transform messages to include author info
      const transformMessage = (msg: any): TransformedMessage => ({
        ts: msg.ts,
        text: msg.text,
        author: msg.user ? userProfiles[msg.user] || { id: msg.user, username: msg.user } : undefined,
        thread_ts: msg.thread_ts,
        reply_count: msg.reply_count || 0,
        reactions: msg.ts ? reactions[msg.ts] || [] : []
      });

      return {
        channel_id: channelId,
        parent_message: transformMessage(parentMessage),
        replies: replies.map(transformMessage),
        participant_count: userIds.length,
        participants: includeProfiles ? Object.values(userProfiles) : undefined,
        total_reactions: Object.values(reactions).flat().length,
        thread_summary: {
          message_count: messages.length,
          first_message_time: parentMessage?.ts,
          last_message_time: messages[messages.length - 1]?.ts,
          is_active: messages[messages.length - 1]?.ts
            ? Date.now() / 1000 - parseFloat((messages[messages.length - 1]?.ts || '0') as string) < 3600
            : false
        }
      };
    } catch (error) {
      throw new Error(`Failed to get conversation context: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Search messages across accessible channels
   */
  async searchMessages(query: string, limit = 10): Promise<any> {
    try {
      const response = await this.client.search.messages({
        query,
        count: limit,
        sort: 'timestamp',
        sort_dir: 'desc'
      });

      if (!response.ok || !response.messages) {
        throw new Error('Search failed');
      }

      // Transform search results to include channel names and usernames
      const transformedMatches = await Promise.all((response.messages.matches || []).map(async (match: any) => {
        // Get channel info
        let channelName = match.channel?.name;
        if (!channelName && match.channel?.id) {
          try {
            const channelInfo = await this.client.conversations.info({ channel: match.channel.id });
            channelName = channelInfo.channel?.name || match.channel.id;
          } catch (e) {
            channelName = match.channel.id;
          }
        }

        // Get user info
        let authorInfo: any = { id: match.user, username: match.username || match.user };
        if (match.user) {
          try {
            const userInfo = await this.client.users.info({ user: match.user });
            if (userInfo.ok && userInfo.user) {
              authorInfo = {
                id: match.user,
                username: userInfo.user.name || match.user,
                real_name: userInfo.user.real_name,
                display_name: userInfo.user.profile?.display_name || userInfo.user.real_name
              };
            }
          } catch (e) {
            // Keep default info
          }
        }

        return {
          text: match.text,
          author: authorInfo,
          channel: {
            id: match.channel?.id,
            name: channelName
          },
          timestamp: match.ts,
          permalink: match.permalink
        };
      }));

      return {
        query,
        total_results: response.messages.total,
        matches: transformedMatches
      };
    } catch (error) {
      throw new Error(`Search failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Get detailed channel information including metadata and member list
   */
  async getChannelInfo(channelId: string, includeMembers = false): Promise<any> {
    try {
      const channelResponse = await this.client.conversations.info({
        channel: channelId,
        include_num_members: true
      });

      if (!channelResponse.ok || !channelResponse.channel) {
        throw new Error('Failed to fetch channel info');
      }

      const channel = channelResponse.channel;

      // Get member list if requested
      let members: any[] = [];
      if (includeMembers) {
        const membersResponse = await this.client.conversations.members({
          channel: channelId,
          limit: 100
        });

        if (membersResponse.ok && membersResponse.members) {
          // Get user details for members
          const memberDetails = await Promise.all(membersResponse.members.slice(0, 20).map(async (userId) => {
            try {
              const userInfo = await this.client.users.info({ user: userId as string });
              if (userInfo.ok && userInfo.user) {
                return {
                  id: userId,
                  username: userInfo.user.name,
                  real_name: userInfo.user.real_name,
                  is_bot: userInfo.user.is_bot,
                  is_active: !userInfo.user.deleted
                };
              }
              return { id: userId, username: userId };
            } catch (e) {
              return { id: userId, username: userId };
            }
          }));
          members = memberDetails.filter(Boolean);
        }
      }

      // Get recent activity
      const historyResponse = await this.client.conversations.history({
        channel: channelId,
        limit: 1
      });

      const lastActivity = historyResponse.ok && historyResponse.messages && historyResponse.messages.length > 0
        ? historyResponse.messages[0]?.ts
        : null;

      return {
        id: channel.id,
        name: channel.name,
        is_private: channel.is_private || false,
        is_archived: channel.is_archived || false,
        topic: channel.topic?.value || '',
        purpose: channel.purpose?.value || '',
        created: channel.created,
        creator: channel.creator,
        member_count: channel.num_members || 0,
        is_general: channel.is_general || false,
        is_member: channel.is_member || false,
        last_activity: lastActivity,
        members: includeMembers ? members : undefined,
        member_preview: includeMembers && members.length > 20
          ? `Showing first 20 of ${channel.num_members} members`
          : undefined
      };
    } catch (error) {
      throw new Error(`Failed to get channel info: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Update an existing message
   */
  async updateMessage(channelId: string, timestamp: string, text: string): Promise<any> {
    try {
      const response = await this.client.chat.update({
        channel: channelId,
        ts: timestamp,
        text
      });

      if (!response.ok) {
        throw new Error(response.error || 'Failed to update message');
      }

      return {
        channel: channelId,
        timestamp: response.ts,
        text,
        updated: true
      };
    } catch (error) {
      throw new Error(`Failed to update message: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Delete a message
   */
  async deleteMessage(channelId: string, timestamp: string): Promise<any> {
    try {
      const response = await this.client.chat.delete({
        channel: channelId,
        ts: timestamp
      });

      if (!response.ok) {
        throw new Error(response.error || 'Failed to delete message');
      }

      return {
        channel: channelId,
        timestamp,
        deleted: true
      };
    } catch (error) {
      throw new Error(`Failed to delete message: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}