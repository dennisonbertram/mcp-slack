import { describe, it, expect, beforeEach, vi } from 'vitest';

describe('SlackCache', () => {
  let cache: any;

  beforeEach(async () => {
    // Import fresh cache for each test
    const cacheModule = await import('../../src/slack/cache.js');
    cache = new cacheModule.SlackCache(300000); // 5 minutes
  });

  describe('Channel Caching', () => {
    it('should cache channel data for the specified TTL', async () => {
      const mockFetcher = vi.fn().mockResolvedValue({
        channels: [{ id: 'C123', name: 'general' }],
        ok: true
      });

      // First call should execute fetcher
      const result1 = await cache.getChannels(mockFetcher);
      expect(mockFetcher).toHaveBeenCalledTimes(1);
      expect(result1.channels).toEqual([{ id: 'C123', name: 'general' }]);

      // Second call should use cache
      const result2 = await cache.getChannels(mockFetcher);
      expect(mockFetcher).toHaveBeenCalledTimes(1); // Still only called once
      expect(result2.channels).toEqual([{ id: 'C123', name: 'general' }]);
    });

    it('should refetch data after cache expiry', async () => {
      // This will fail initially because we haven't implemented cache
      const shortCache = await import('../../src/slack/cache.js');
      const cache = new shortCache.SlackCache(1); // 1ms TTL

      const mockFetcher = vi.fn()
        .mockResolvedValueOnce({ channels: [{ id: 'C123', name: 'general' }], ok: true })
        .mockResolvedValueOnce({ channels: [{ id: 'C456', name: 'random' }], ok: true });

      // First call
      await cache.getChannels(mockFetcher);
      expect(mockFetcher).toHaveBeenCalledTimes(1);

      // Wait for cache to expire
      await new Promise(resolve => setTimeout(resolve, 10));

      // Second call should refetch
      const result = await cache.getChannels(mockFetcher);
      expect(mockFetcher).toHaveBeenCalledTimes(2);
      expect(result.channels).toEqual([{ id: 'C456', name: 'random' }]);
    });
  });

  describe('User Caching', () => {
    it('should cache user data independently of channels', async () => {
      const channelFetcher = vi.fn().mockResolvedValue({
        channels: [{ id: 'C123', name: 'general' }],
        ok: true
      });
      const userFetcher = vi.fn().mockResolvedValue({
        members: [{ id: 'U123', name: 'john' }],
        ok: true
      });

      // Cache channels
      await cache.getChannels(channelFetcher);
      expect(channelFetcher).toHaveBeenCalledTimes(1);

      // Cache users (should not affect channel cache)
      await cache.getUsers(userFetcher);
      expect(userFetcher).toHaveBeenCalledTimes(1);

      // Verify both are cached independently
      await cache.getChannels(channelFetcher);
      await cache.getUsers(userFetcher);

      expect(channelFetcher).toHaveBeenCalledTimes(1);
      expect(userFetcher).toHaveBeenCalledTimes(1);
    });
  });

  describe('Cache Invalidation', () => {
    it('should invalidate specific cache types', async () => {
      const channelFetcher = vi.fn().mockResolvedValue({
        channels: [{ id: 'C123', name: 'general' }],
        ok: true
      });
      const userFetcher = vi.fn().mockResolvedValue({
        members: [{ id: 'U123', name: 'john' }],
        ok: true
      });

      // Cache both
      await cache.getChannels(channelFetcher);
      await cache.getUsers(userFetcher);

      // Invalidate only channels
      cache.invalidate('channels');

      // Channels should refetch, users should still be cached
      await cache.getChannels(channelFetcher);
      await cache.getUsers(userFetcher);

      expect(channelFetcher).toHaveBeenCalledTimes(2); // Refetched
      expect(userFetcher).toHaveBeenCalledTimes(1); // Still cached
    });

    it('should invalidate all caches when no type specified', async () => {
      const channelFetcher = vi.fn().mockResolvedValue({
        channels: [{ id: 'C123', name: 'general' }],
        ok: true
      });
      const userFetcher = vi.fn().mockResolvedValue({
        members: [{ id: 'U123', name: 'john' }],
        ok: true
      });

      // Cache both
      await cache.getChannels(channelFetcher);
      await cache.getUsers(userFetcher);

      // Invalidate all
      cache.invalidate();

      // Both should refetch
      await cache.getChannels(channelFetcher);
      await cache.getUsers(userFetcher);

      expect(channelFetcher).toHaveBeenCalledTimes(2); // Refetched
      expect(userFetcher).toHaveBeenCalledTimes(2); // Refetched
    });
  });

  describe('Error Handling', () => {
    it('should not cache failed requests', async () => {
      const failingFetcher = vi.fn().mockRejectedValue(new Error('API Error'));

      await expect(cache.getChannels(failingFetcher)).rejects.toThrow('API Error');
      expect(failingFetcher).toHaveBeenCalledTimes(1);

      // Should try again on next call (not cached)
      await expect(cache.getChannels(failingFetcher)).rejects.toThrow('API Error');
      expect(failingFetcher).toHaveBeenCalledTimes(2);
    });
  });
});