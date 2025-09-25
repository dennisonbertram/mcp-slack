import { describe, it, expect, beforeEach } from 'vitest';

describe('Config Validation', () => {
  beforeEach(() => {
    // Clear environment variables for clean tests
    delete process.env.SLACK_BOT_TOKEN;
    delete process.env.SLACK_TEAM_ID;
    delete process.env.SLACK_CHANNEL_IDS;
  });

  describe('Valid Configuration', () => {
    it('should validate correct bot token format', async () => {
      process.env.SLACK_BOT_TOKEN = 'xoxb-valid-token-123456';
      process.env.SLACK_TEAM_ID = 'T123ABCDEF';

      const { createConfig } = await import('../../src/config/index.js');

      expect(() => createConfig()).not.toThrow();
    });

    it('should validate correct team ID format', async () => {
      process.env.SLACK_BOT_TOKEN = 'xoxb-valid-token-123456';
      process.env.SLACK_TEAM_ID = 'T123ABCDEF';

      const { createConfig } = await import('../../src/config/index.js');
      const config = createConfig();

      expect(config.slack.teamId).toBe('T123ABCDEF');
    });

    it('should parse optional channel IDs correctly', async () => {
      process.env.SLACK_BOT_TOKEN = 'xoxb-valid-token-123456';
      process.env.SLACK_TEAM_ID = 'T123ABCDEF';
      process.env.SLACK_CHANNEL_IDS = 'C123ABCDEF,G456GHIJKL,D789MNOPQR';

      const { createConfig } = await import('../../src/config/index.js');
      const config = createConfig();

      expect(config.slack.channelIds).toEqual(['C123ABCDEF', 'G456GHIJKL', 'D789MNOPQR']);
    });
  });

  describe('Invalid Configuration', () => {
    it('should reject invalid bot token format', async () => {
      process.env.SLACK_BOT_TOKEN = 'invalid-token';
      process.env.SLACK_TEAM_ID = 'T123ABCDEF';

      const { createConfig } = await import('../../src/config/index.js');

      expect(() => createConfig()).toThrow();
    });

    it('should reject invalid team ID format', async () => {
      process.env.SLACK_BOT_TOKEN = 'xoxb-valid-token-123456';
      process.env.SLACK_TEAM_ID = 'invalid-team-id';

      const { createConfig } = await import('../../src/config/index.js');

      expect(() => createConfig()).toThrow();
    });

    it('should reject invalid channel ID format', async () => {
      process.env.SLACK_BOT_TOKEN = 'xoxb-valid-token-123456';
      process.env.SLACK_TEAM_ID = 'T123ABCDEF';
      process.env.SLACK_CHANNEL_IDS = 'C123ABCDEF,INVALID_CHANNEL';

      const { createConfig } = await import('../../src/config/index.js');

      expect(() => createConfig()).toThrow();
    });

    it('should require SLACK_BOT_TOKEN', async () => {
      process.env.SLACK_TEAM_ID = 'T123ABCDEF';

      const { createConfig } = await import('../../src/config/index.js');

      expect(() => createConfig()).toThrow();
    });

    it('should require SLACK_TEAM_ID', async () => {
      process.env.SLACK_BOT_TOKEN = 'xoxb-valid-token-123456';

      const { createConfig } = await import('../../src/config/index.js');

      expect(() => createConfig()).toThrow();
    });
  });
});