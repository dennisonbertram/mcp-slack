import { describe, it, expect, beforeEach, vi } from 'vitest';

describe('SlackClient', () => {
  let slackClient: any;

  beforeEach(async () => {
    const clientModule = await import('../../src/slack/client.js');
    slackClient = new clientModule.SlackClient('xoxb-test-token');
  });

  describe('Initialization', () => {
    it('should initialize with official Slack SDK', async () => {
      expect(slackClient).toBeDefined();
      expect(slackClient.client).toBeDefined();
    });

    it('should setup cache with default TTL', async () => {
      expect(slackClient.cache).toBeDefined();
    });

    it('should accept custom slackApiUrl for testing', async () => {
      const clientModule = await import('../../src/slack/client.js');
      const customClient = new clientModule.SlackClient('xoxb-test-token', {
        slackApiUrl: 'http://localhost:3456'
      });

      expect(customClient).toBeDefined();
    });
  });

  describe('Channel Operations', () => {
    it('should list channels with caching', async () => {
      const mockChannels = {
        ok: true,
        channels: [
          { id: 'C123', name: 'general', is_channel: true },
          { id: 'C456', name: 'random', is_channel: true }
        ],
        response_metadata: { next_cursor: '' }
      };

      // Mock the SDK's conversations.list method
      slackClient.client.conversations = {
        list: vi.fn().mockResolvedValue(mockChannels)
      };

      const result = await slackClient.listChannels();

      expect(result).toEqual(mockChannels);
      expect(slackClient.client.conversations.list).toHaveBeenCalledWith({
        limit: 100,
        cursor: undefined,
        exclude_archived: true,
        types: 'public_channel,private_channel'
      });
    });

    it('should use cursor for pagination', async () => {
      slackClient.client.conversations = {
        list: vi.fn().mockResolvedValue({ ok: true, channels: [] })
      };

      await slackClient.listChannels(50, 'cursor-123');

      expect(slackClient.client.conversations.list).toHaveBeenCalledWith({
        limit: 50,
        cursor: 'cursor-123',
        exclude_archived: true,
        types: 'public_channel,private_channel'
      });
    });

    it('should get channel history', async () => {
      const mockHistory = {
        ok: true,
        messages: [
          { text: 'Hello world', ts: '1234567890.123456' }
        ]
      };

      slackClient.client.conversations = {
        history: vi.fn().mockResolvedValue(mockHistory)
      };

      const result = await slackClient.getChannelHistory('C123', 10);

      expect(result).toEqual(mockHistory);
      expect(slackClient.client.conversations.history).toHaveBeenCalledWith({
        channel: 'C123',
        limit: 10
      });
    });
  });

  describe('Message Operations', () => {
    it('should post messages with sanitization', async () => {
      const mockResponse = {
        ok: true,
        channel: 'C123',
        ts: '1234567890.123456',
        message: { text: 'Hello &lt;!channel&gt;' }
      };

      slackClient.client.chat = {
        postMessage: vi.fn().mockResolvedValue(mockResponse)
      };

      const result = await slackClient.postMessage('C123', 'Hello <!channel>');

      expect(result).toEqual(mockResponse);
      expect(slackClient.client.chat.postMessage).toHaveBeenCalledWith({
        channel: 'C123',
        text: 'Hello &lt;!channel&gt;',
        thread_ts: undefined
      });
    });

    it('should post thread replies', async () => {
      slackClient.client.chat = {
        postMessage: vi.fn().mockResolvedValue({ ok: true })
      };

      await slackClient.postMessage('C123', 'Reply text', '1234567890.123456');

      expect(slackClient.client.chat.postMessage).toHaveBeenCalledWith({
        channel: 'C123',
        text: 'Reply text',
        thread_ts: '1234567890.123456'
      });
    });

    it('should add reactions to messages', async () => {
      slackClient.client.reactions = {
        add: vi.fn().mockResolvedValue({ ok: true })
      };

      await slackClient.addReaction('C123', '1234567890.123456', 'thumbsup');

      expect(slackClient.client.reactions.add).toHaveBeenCalledWith({
        channel: 'C123',
        timestamp: '1234567890.123456',
        name: 'thumbsup'
      });
    });

    it('should get thread replies', async () => {
      const mockReplies = {
        ok: true,
        messages: [
          { text: 'Original message', ts: '1234567890.123456' },
          { text: 'Reply', ts: '1234567890.234567', thread_ts: '1234567890.123456' }
        ]
      };

      slackClient.client.conversations = {
        replies: vi.fn().mockResolvedValue(mockReplies)
      };

      const result = await slackClient.getThreadReplies('C123', '1234567890.123456');

      expect(result).toEqual(mockReplies);
      expect(slackClient.client.conversations.replies).toHaveBeenCalledWith({
        channel: 'C123',
        ts: '1234567890.123456'
      });
    });
  });

  describe('User Operations', () => {
    it('should list users with caching', async () => {
      const mockUsers = {
        ok: true,
        members: [
          { id: 'U123', name: 'john', real_name: 'John Doe' },
          { id: 'U456', name: 'jane', real_name: 'Jane Smith' }
        ]
      };

      slackClient.client.users = {
        list: vi.fn().mockResolvedValue(mockUsers)
      };

      const result = await slackClient.getUsers();

      expect(result).toEqual(mockUsers);
      expect(slackClient.client.users.list).toHaveBeenCalledWith({
        limit: 100,
        cursor: undefined
      });
    });

    it('should get user profile', async () => {
      const mockProfile = {
        ok: true,
        profile: {
          real_name: 'John Doe',
          email: 'john@example.com'
        }
      };

      slackClient.client.users = {
        profile: {
          get: vi.fn().mockResolvedValue(mockProfile)
        }
      };

      const result = await slackClient.getUserProfile('U123');

      expect(result).toEqual(mockProfile);
      expect(slackClient.client.users.profile.get).toHaveBeenCalledWith({
        user: 'U123',
        include_labels: true
      });
    });
  });

  describe('Caching', () => {
    it('should cache channel lists', async () => {
      const mockChannels = { ok: true, channels: [] };
      slackClient.client.conversations = {
        list: vi.fn().mockResolvedValue(mockChannels)
      };

      // First call
      await slackClient.listChannels();
      expect(slackClient.client.conversations.list).toHaveBeenCalledTimes(1);

      // Second call should use cache
      await slackClient.listChannels();
      expect(slackClient.client.conversations.list).toHaveBeenCalledTimes(1);
    });

    it('should cache user lists independently', async () => {
      const mockChannels = { ok: true, channels: [] };
      const mockUsers = { ok: true, members: [] };

      slackClient.client.conversations = {
        list: vi.fn().mockResolvedValue(mockChannels)
      };
      slackClient.client.users = {
        list: vi.fn().mockResolvedValue(mockUsers)
      };

      // Cache both
      await slackClient.listChannels();
      await slackClient.getUsers();

      expect(slackClient.client.conversations.list).toHaveBeenCalledTimes(1);
      expect(slackClient.client.users.list).toHaveBeenCalledTimes(1);

      // Use cached versions
      await slackClient.listChannels();
      await slackClient.getUsers();

      expect(slackClient.client.conversations.list).toHaveBeenCalledTimes(1);
      expect(slackClient.client.users.list).toHaveBeenCalledTimes(1);
    });

    it('should invalidate cache after posting messages', async () => {
      slackClient.client.chat = {
        postMessage: vi.fn().mockResolvedValue({ ok: true })
      };

      const cacheSpy = vi.spyOn(slackClient.cache, 'invalidate');

      await slackClient.postMessage('C123', 'test message');

      expect(cacheSpy).toHaveBeenCalledWith('messages');
    });

    it('should support manual cache invalidation', () => {
      const cacheSpy = vi.spyOn(slackClient.cache, 'invalidate');

      slackClient.invalidateCache('channels');

      expect(cacheSpy).toHaveBeenCalledWith('channels');
    });
  });
});