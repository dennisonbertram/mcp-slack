// Test setup file for Vitest
import dotenv from 'dotenv';

// Load test environment variables
dotenv.config({ path: '.env.test' });

// Set default test environment variables if not provided
process.env.SLACK_BOT_TOKEN = process.env.SLACK_BOT_TOKEN || 'xoxb-test-token-123456';
process.env.SLACK_TEAM_ID = process.env.SLACK_TEAM_ID || 'T123456';
process.env.NODE_ENV = 'test';