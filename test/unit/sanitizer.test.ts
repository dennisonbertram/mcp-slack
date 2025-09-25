import { describe, it, expect } from 'vitest';

describe('MessageSanitizer', () => {
  describe('Message Sanitization', () => {
    it('should sanitize mass mention tags by default', async () => {
      const { MessageSanitizer } = await import('../../src/utils/sanitizer.js');

      const result = MessageSanitizer.sanitize('Hello <!channel>, this is a test <!here> message <!everyone>');

      expect(result).toBe('Hello &lt;!channel&gt;, this is a test &lt;!here&gt; message &lt;!everyone&gt;');
    });

    it('should allow mass mentions when explicitly enabled', async () => {
      const { MessageSanitizer } = await import('../../src/utils/sanitizer.js');

      const result = MessageSanitizer.sanitize('Hello <!channel>!', { allowMentions: true });

      expect(result).toBe('Hello <!channel>!');
    });

    it('should enforce Slack maximum message length', async () => {
      const { MessageSanitizer } = await import('../../src/utils/sanitizer.js');

      const longMessage = 'a'.repeat(50000); // Longer than Slack's 40k limit
      const result = MessageSanitizer.sanitize(longMessage);

      expect(result.length).toBeLessThanOrEqual(40000);
      expect(result.endsWith('...')).toBe(true);
    });

    it('should use custom max length when specified', async () => {
      const { MessageSanitizer } = await import('../../src/utils/sanitizer.js');

      const message = 'a'.repeat(200);
      const result = MessageSanitizer.sanitize(message, { maxLength: 100 });

      expect(result.length).toBe(100);
      expect(result.endsWith('...')).toBe(true);
      expect(result).toBe('a'.repeat(97) + '...');
    });

    it('should not modify messages under the length limit', async () => {
      const { MessageSanitizer } = await import('../../src/utils/sanitizer.js');

      const message = 'This is a normal message';
      const result = MessageSanitizer.sanitize(message);

      expect(result).toBe(message);
    });
  });

  describe('Channel ID Validation', () => {
    it('should validate public channel IDs (C prefix)', async () => {
      const { MessageSanitizer } = await import('../../src/utils/sanitizer.js');

      expect(MessageSanitizer.validateChannelId('C123ABCDEF')).toBe(true);
      expect(MessageSanitizer.validateChannelId('C1234567890')).toBe(true);
    });

    it('should validate private channel IDs (G prefix)', async () => {
      const { MessageSanitizer } = await import('../../src/utils/sanitizer.js');

      expect(MessageSanitizer.validateChannelId('G123ABCDEF')).toBe(true);
      expect(MessageSanitizer.validateChannelId('G987654321')).toBe(true);
    });

    it('should validate DM channel IDs (D prefix)', async () => {
      const { MessageSanitizer } = await import('../../src/utils/sanitizer.js');

      expect(MessageSanitizer.validateChannelId('D123ABCDEF')).toBe(true);
      expect(MessageSanitizer.validateChannelId('D987654321')).toBe(true);
    });

    it('should validate workspace DM IDs (W prefix)', async () => {
      const { MessageSanitizer } = await import('../../src/utils/sanitizer.js');

      expect(MessageSanitizer.validateChannelId('W123ABCDEF')).toBe(true);
    });

    it('should reject invalid channel ID formats', async () => {
      const { MessageSanitizer } = await import('../../src/utils/sanitizer.js');

      expect(MessageSanitizer.validateChannelId('invalid')).toBe(false);
      expect(MessageSanitizer.validateChannelId('123ABCDEF')).toBe(false); // Missing prefix
      expect(MessageSanitizer.validateChannelId('X123ABCDEF')).toBe(false); // Wrong prefix
      expect(MessageSanitizer.validateChannelId('C123')).toBe(false); // Too short
      expect(MessageSanitizer.validateChannelId('')).toBe(false);
    });
  });

  describe('User ID Validation', () => {
    it('should validate regular user IDs (U prefix)', async () => {
      const { MessageSanitizer } = await import('../../src/utils/sanitizer.js');

      expect(MessageSanitizer.validateUserId('U123ABCDEF')).toBe(true);
      expect(MessageSanitizer.validateUserId('U1234567890')).toBe(true);
    });

    it('should validate workspace user IDs (W prefix)', async () => {
      const { MessageSanitizer } = await import('../../src/utils/sanitizer.js');

      expect(MessageSanitizer.validateUserId('W123ABCDEF')).toBe(true);
    });

    it('should validate bot user IDs (B prefix)', async () => {
      const { MessageSanitizer } = await import('../../src/utils/sanitizer.js');

      expect(MessageSanitizer.validateUserId('B123ABCDEF')).toBe(true);
    });

    it('should reject invalid user ID formats', async () => {
      const { MessageSanitizer } = await import('../../src/utils/sanitizer.js');

      expect(MessageSanitizer.validateUserId('invalid')).toBe(false);
      expect(MessageSanitizer.validateUserId('123ABCDEF')).toBe(false); // Missing prefix
      expect(MessageSanitizer.validateUserId('X123ABCDEF')).toBe(false); // Wrong prefix
      expect(MessageSanitizer.validateUserId('')).toBe(false);
    });
  });

  describe('Channel Type Detection', () => {
    it('should detect public channels', async () => {
      const { MessageSanitizer } = await import('../../src/utils/sanitizer.js');

      expect(MessageSanitizer.getChannelType('C123ABCDEF')).toBe('public');
    });

    it('should detect private channels', async () => {
      const { MessageSanitizer } = await import('../../src/utils/sanitizer.js');

      expect(MessageSanitizer.getChannelType('G123ABCDEF')).toBe('private');
    });

    it('should detect DM channels', async () => {
      const { MessageSanitizer } = await import('../../src/utils/sanitizer.js');

      expect(MessageSanitizer.getChannelType('D123ABCDEF')).toBe('dm');
    });

    it('should detect workspace DM channels', async () => {
      const { MessageSanitizer } = await import('../../src/utils/sanitizer.js');

      expect(MessageSanitizer.getChannelType('W123ABCDEF')).toBe('workspace');
    });

    it('should return unknown for invalid channel IDs', async () => {
      const { MessageSanitizer } = await import('../../src/utils/sanitizer.js');

      expect(MessageSanitizer.getChannelType('invalid')).toBe('unknown');
      expect(MessageSanitizer.getChannelType('X123ABCDEF')).toBe('unknown');
    });
  });
});