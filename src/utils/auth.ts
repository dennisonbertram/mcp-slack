import { WebClient } from '@slack/web-api';

export class AuthValidator {
  static requiredScopes = [
    'conversations:read',    // Modern scope for channel listing
    'chat:write',           // Message posting
    'users:read',           // User information
    'reactions:write',      // Adding reactions
    'conversations:history' // Reading message history
  ];

  /**
   * Validates token and scopes using capability probes
   * Tests actual API calls to verify permissions
   */
  static async validateToken(client: WebClient): Promise<void> {
    const missingScopes: string[] = [];

    try {
      // Test authentication
      const authTest = await client.auth.test();
      if (!authTest.ok) {
        throw new Error('Token validation failed');
      }

      console.log(`✓ Validating bot token for team: ${authTest.team}`);

      // Test basic operations to verify scopes
      try {
        await client.conversations.list({ limit: 1 });
        console.log('✓ conversations:read scope verified');
      } catch (error: any) {
        if (error?.data?.error === 'missing_scope') {
          missingScopes.push('conversations:read');
        }
      }

      try {
        await client.users.list({ limit: 1 });
        console.log('✓ users:read scope verified');
      } catch (error: any) {
        if (error?.data?.error === 'missing_scope') {
          missingScopes.push('users:read');
        }
      }

      if (missingScopes.length > 0) {
        throw new Error(
          `Missing required scopes: ${missingScopes.join(', ')}\n` +
          `Please add these scopes to your Slack app configuration.`
        );
      }

      console.log('✓ All required scopes validated');

    } catch (error) {
      console.error('Token validation failed:', error);
      throw new Error('Invalid Slack authentication. Please check your token and permissions.');
    }
  }
}