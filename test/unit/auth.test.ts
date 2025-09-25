import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { MockSlackServer } from '../mocks/slack-server.js';
import { WebClient } from '@slack/web-api';

describe('AuthValidator', () => {
  let mockServer: MockSlackServer;
  let serverUrl: string;
  let client: WebClient;

  beforeEach(async () => {
    mockServer = new MockSlackServer();
    serverUrl = await mockServer.start();
    mockServer.resetRequestCount();
  });

  afterEach(async () => {
    await mockServer.stop();
  });

  describe('Token Validation', () => {
    it('should validate a working token with all required scopes', async () => {
      client = new WebClient('xoxb-valid-token', {
        slackApiUrl: serverUrl
      });

      const { AuthValidator } = await import('../../src/utils/auth.js');

      // Should not throw for valid token
      await expect(AuthValidator.validateToken(client)).resolves.not.toThrow();
    });

    it('should reject invalid/expired tokens', async () => {
      client = new WebClient('xoxb-invalid-token', {
        slackApiUrl: serverUrl
      });

      // Override the mock to return auth failure
      const originalPost = mockServer['app'].post;
      vi.spyOn(mockServer['app'], 'post').mockImplementation('/api/auth.test', (req, res) => {
        res.status(401).json({
          ok: false,
          error: 'invalid_auth'
        });
      });

      const { AuthValidator } = await import('../../src/utils/auth.js');

      await expect(AuthValidator.validateToken(client)).rejects.toThrow('Invalid Slack authentication');
    });

    it('should use capability probes to verify permissions', async () => {
      client = new WebClient('xoxb-valid-token', {
        slackApiUrl: serverUrl
      });

      const { AuthValidator } = await import('../../src/utils/auth.js');

      // Mock console.log to capture validation messages
      const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

      await AuthValidator.validateToken(client);

      // Should have tested basic capabilities
      expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('conversations:read scope verified'));
      expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('users:read scope verified'));
      expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('All required scopes validated'));

      consoleSpy.mockRestore();
    });

    it('should detect missing scopes using capability probes', async () => {
      client = new WebClient('xoxb-limited-token', {
        slackApiUrl: serverUrl
      });

      // Override conversations.list to return missing_scope error
      const originalApp = mockServer['app'];
      const mockApp = {
        ...originalApp,
        post: vi.fn((path: string, handler: any) => {
          if (path === '/api/conversations.list') {
            return originalApp.post(path, (req: any, res: any) => {
              res.json({
                ok: false,
                error: 'missing_scope',
                needed: 'conversations:read'
              });
            });
          }
          return originalApp.post(path, handler);
        })
      };

      const { AuthValidator } = await import('../../src/utils/auth.js');

      await expect(AuthValidator.validateToken(client)).rejects.toThrow('Missing required scopes: conversations:read');
    });

    it('should handle network errors gracefully', async () => {
      // Create client with invalid URL to force network error
      client = new WebClient('xoxb-valid-token', {
        slackApiUrl: 'http://non-existent-server:9999'
      });

      const { AuthValidator } = await import('../../src/utils/auth.js');

      await expect(AuthValidator.validateToken(client)).rejects.toThrow('Token validation failed');
    });
  });

  describe('Scope Requirements', () => {
    it('should verify all required scopes are defined', async () => {
      const { AuthValidator } = await import('../../src/utils/auth.js');

      // Should have specific scopes listed
      const requiredScopes = (AuthValidator as any).requiredScopes;
      expect(requiredScopes).toContain('conversations:read');
      expect(requiredScopes).toContain('chat:write');
      expect(requiredScopes).toContain('users:read');
      expect(requiredScopes).toContain('reactions:write');
      expect(requiredScopes).toContain('conversations:history');
    });

    it('should validate each required scope individually', async () => {
      client = new WebClient('xoxb-valid-token', {
        slackApiUrl: serverUrl
      });

      const { AuthValidator } = await import('../../src/utils/auth.js');

      const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

      await AuthValidator.validateToken(client);

      // Should have tested multiple scopes
      expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('conversations:read'));
      expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('users:read'));

      consoleSpy.mockRestore();
    });
  });

  describe('Authentication Flow', () => {
    it('should log team information on successful validation', async () => {
      client = new WebClient('xoxb-valid-token', {
        slackApiUrl: serverUrl
      });

      const { AuthValidator } = await import('../../src/utils/auth.js');

      const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

      await AuthValidator.validateToken(client);

      expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('Validating bot token for team: Test Team'));

      consoleSpy.mockRestore();
    });

    it('should handle auth.test failure', async () => {
      client = new WebClient('xoxb-invalid-token', {
        slackApiUrl: serverUrl + '/api/error/invalid_auth'
      });

      const { AuthValidator } = await import('../../src/utils/auth.js');

      await expect(AuthValidator.validateToken(client)).rejects.toThrow('Invalid Slack authentication');
    });
  });
});