# MCP Slack Server Implementation Plan

**Version**: 2.0.0
**Date**: September 25, 2025
**Target Completion**: 4 Weeks
**Last Updated**: September 25, 2025 - Enhanced with security, performance, and architecture improvements

---

## 1. Project Setup Checklist ✅

### Configuration Files (COMPLETED)
- [x] **tsconfig.json** - TypeScript configuration with strict mode
  - ES2022 target for modern JavaScript features
  - Strict type checking enabled
  - Source maps for debugging
- [x] **.gitignore** - Comprehensive ignore patterns
  - Environment files protection
  - Build artifacts exclusion
  - IDE files filtering
- [x] **.env.example** - Environment template with documentation
  - Required: SLACK_BOT_TOKEN, SLACK_TEAM_ID
  - Optional: SLACK_CHANNEL_IDS, LOG_LEVEL, SLACK_RATE_LIMIT
- [x] **README.md** - Complete documentation
  - Installation instructions
  - Configuration guide
  - Usage examples
  - Troubleshooting section

### Additional Files Needed
- [ ] **package-lock.json** - Will be generated on npm install
- [ ] **LICENSE** - MIT license file
- [ ] **CONTRIBUTING.md** - Contribution guidelines
- [ ] **.eslintrc.json** - Linting configuration
- [ ] **.prettierrc** - Code formatting rules
- [ ] **vitest.config.ts** - Test configuration

---

## 2. Dependency Management Plan

### Current Dependencies
```json
{
  "dependencies": {
    "@modelcontextprotocol/sdk": "1.0.1"
  },
  "devDependencies": {
    "@types/node": "^22",
    "shx": "^0.3.4",
    "typescript": "^5.6.2"
  }
}
```

### Dependencies to Add
```bash
# Core dependencies
npm install @slack/web-api@^7.0.0          # Official Slack SDK
npm install zod@^3.23.0                    # Schema validation
npm install dotenv@^16.4.0                 # Environment management
npm install lru-cache@^10.0.0              # Simple caching

# Development dependencies
npm install -D vitest@^1.0.0               # Testing framework
npm install -D eslint@^8.57.0              # Linting
npm install -D @typescript-eslint/parser@^6.0.0
npm install -D @typescript-eslint/eslint-plugin@^6.0.0
npm install -D prettier@^3.2.0             # Formatting
npm install -D tsx@^4.0.0                  # TypeScript execution
npm install -D express@^4.18.0             # For mock server in tests
npm install -D @types/express@^4.17.0      # Express types
```

---

## 3. Enhanced Architecture Design

### Core Architecture Principles
- **Separation of Concerns**: Distinct modules for Slack API, MCP protocol, and business logic
- **Official SDK Usage**: Leverage @slack/web-api instead of raw fetch for reliability
- **Robust Error Handling**: Comprehensive error mapping and retry strategies
- **Performance First**: Built-in caching, rate limiting, and batch processing
- **Security by Default**: Token validation, scope checking, message sanitization

### Updated Directory Structure
```
src/
├── config/           # Configuration and validation
│   ├── index.ts      # Main config loader with Zod
│   └── schemas.ts    # Zod schemas for all inputs
├── slack/            # Slack-specific logic
│   ├── client.ts     # Enhanced SlackClient with SDK
│   ├── cache.ts      # LRU cache implementation
│   └── errors.ts     # Error mapping and handling
├── tools/            # MCP tool implementations
│   ├── index.ts      # Tool registration
│   ├── channels.ts   # Channel operations
│   ├── messages.ts   # Message operations
│   └── users.ts      # User operations
├── resources/        # MCP resources
├── prompts/          # MCP prompts
├── utils/            # Shared utilities
│   ├── auth.ts       # Token validation
│   ├── sanitizer.ts  # Message sanitization
│   ├── metrics.ts    # Performance metrics
│   └── health.ts     # Health checks
├── types/            # TypeScript definitions
└── index.ts          # Entry point
```

## 4. File Structure Implementation Steps

### Phase 1: Create Enhanced Structure
```bash
# Create comprehensive directory structure
mkdir -p src/{config,slack,tools,resources,prompts,types,utils}
mkdir -p test/{unit,integration,e2e,mocks}
mkdir -p docs/{api,architecture}

# Move existing file
mv index.ts src/index.ts
```

### Phase 2: Modular Decomposition
Create the following files:

#### src/server.ts (MCP Server Setup)
```typescript
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { registerTools } from "./tools/index.js";
import { registerResources } from "./resources/index.js";
import { registerPrompts } from "./prompts/index.js";

export async function createServer() {
  const server = new McpServer({
    name: "Slack MCP Server",
    version: "1.0.0"
  });

  await registerTools(server);
  await registerResources(server);
  await registerPrompts(server);

  return server;
}
```

#### src/config/index.ts (Configuration Management)
```typescript
import { z } from 'zod';
import dotenv from 'dotenv';

dotenv.config();

const ConfigSchema = z.object({
  slack: z.object({
    botToken: z.string().startsWith('xoxb-'),
    teamId: z.string().regex(/^T[A-Z0-9]+$/),
    channelIds: z.array(z.string().regex(/^[CGDW][A-Z0-9]+$/)).optional()
  })
});

export const config = ConfigSchema.parse({
  slack: {
    botToken: process.env.SLACK_BOT_TOKEN,
    teamId: process.env.SLACK_TEAM_ID,
    channelIds: process.env.SLACK_CHANNEL_IDS?.split(',').filter(Boolean)
  }
});
```

#### src/slack/client.ts (Enhanced with Official SDK)
```typescript
import { WebClient, WebClientOptions } from '@slack/web-api';
import { LogLevel } from '@slack/logger';
import PQueue from 'p-queue';
import { SlackCache } from './cache';
import { SlackErrorHandler } from './errors';
import { config } from '../config';

export class SlackClient {
  private client: WebClient;
  private cache: SlackCache;

  constructor(token: string, options?: { slackApiUrl?: string }) {
    // Initialize official Slack SDK with built-in rate limiting
    this.client = new WebClient(token, {
      logLevel: LogLevel.WARN, // Reduce noise for local development
      slackApiUrl: options?.slackApiUrl, // Support mock server for testing
      retryConfig: {
        retries: 3,
        factor: 2.0
      },
      rejectRateLimitedCalls: false // SDK handles rate limits
    });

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

  async getUsers(limit = 100, cursor?: string) {
    return this.cache.getUsers(async () => {
      return this.client.users.list({ limit, cursor });
    });
  }

  async getChannelHistory(channel: string, limit = 100) {
    return this.client.conversations.history({ channel, limit });
  }

  // Simple cache invalidation
  invalidateCache(type?: 'channels' | 'users' | 'messages'): void {
    this.cache.invalidate(type);
  }
}
```

#### src/tools/channels.ts
```typescript
export function registerChannelTools(server: McpServer, client: SlackClient) {
  // slack_list_channels
  // slack_get_channel_history
}
```

#### src/tools/messages.ts
```typescript
export function registerMessageTools(server: McpServer, client: SlackClient) {
  // slack_post_message
  // slack_reply_to_thread
  // slack_add_reaction
  // slack_get_thread_replies
}
```

#### src/tools/users.ts
```typescript
export function registerUserTools(server: McpServer, client: SlackClient) {
  // slack_get_users
  // slack_get_user_profile
}
```

---

## 4. Slack API Validation Report

### ✅ API Methods Used Correctly
Based on Context7 research of official Slack Web API documentation:

| Method | Current Implementation | API Compliance | Notes |
|--------|----------------------|----------------|-------|
| conversations.list | ✅ Correct | ✅ Valid | Proper pagination with cursor |
| conversations.info | ✅ Correct | ✅ Valid | Used for channel details |
| chat.postMessage | ✅ Correct | ✅ Valid | Standard message posting |
| reactions.add | ✅ Correct | ✅ Valid | Emoji reaction support |
| conversations.history | ✅ Correct | ✅ Valid | Message history retrieval |
| conversations.replies | ✅ Correct | ✅ Valid | Thread replies fetching |
| users.list | ✅ Correct | ✅ Valid | User listing with pagination |
| users.profile.get | ✅ Correct | ✅ Valid | Profile information |

### ⚠️ Improvements Needed

1. **Rate Limiting Enhancement**
   - Current: Basic error handling
   - Required: Implement Retry-After header parsing
   - Solution: Use p-queue with dynamic delays

2. **Pagination Handling**
   - Current: Manual cursor management
   - Required: Automatic pagination for large results
   - Solution: Implement async iterators

3. **Error Response Structure**
   - Current: Generic error messages
   - Required: Detailed error codes (rate_limited, channel_not_found)
   - Solution: Create error mapping system

### 📊 Rate Limit Tiers
```typescript
const RATE_LIMITS = {
  tier1: { rpm: 1, burst: 1 },      // Minimal usage
  tier2: { rpm: 20, burst: 20 },    // Most methods (default)
  tier3: { rpm: 50, burst: 50 },    // List methods
  tier4: { rpm: 100, burst: 100 },  // High-volume methods
  special: { rpm: 60, burst: 1 }    // chat.postMessage (1/sec)
};
```

---

## 5. Security Enhancements

### Token Validation & Scope Management
```typescript
// src/utils/auth.ts
import { WebClient } from '@slack/web-api';

export class AuthValidator {
  private static requiredScopes = [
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
```

### Message Sanitization
```typescript
// src/utils/sanitizer.ts
export class MessageSanitizer {
  static sanitize(text: string, options: {
    allowMentions?: boolean;
    maxLength?: number;
  } = {}): string {
    let sanitized = text;

    // Prevent mass mentions unless explicitly allowed
    if (!options.allowMentions) {
      sanitized = sanitized
        .replace(/<!channel>/g, '&lt;!channel&gt;')
        .replace(/<!here>/g, '&lt;!here&gt;')
        .replace(/<!everyone>/g, '&lt;!everyone&gt;');
    }

    // Enforce Slack's maximum message length
    const maxLength = options.maxLength || 40000;
    if (sanitized.length > maxLength) {
      sanitized = sanitized.substring(0, maxLength - 3) + '...';
    }

    return sanitized;
  }

  static validateChannelId(channelId: string): boolean {
    // C = public channel, G = private channel/group, D = DM, W = workspace DM
    return /^[CGDW][A-Z0-9]+$/.test(channelId);
  }

  static validateUserId(userId: string): boolean {
    // U = user, W = workspace user, B = bot user
    return /^[UWB][A-Z0-9]+$/.test(userId);
  }

  static getChannelType(channelId: string): 'public' | 'private' | 'dm' | 'workspace' | 'unknown' {
    if (channelId.startsWith('C')) return 'public';
    if (channelId.startsWith('G')) return 'private';
    if (channelId.startsWith('D')) return 'dm';
    if (channelId.startsWith('W')) return 'workspace';
    return 'unknown';
  }
}
```


---

## 6. Simple Caching

### Basic LRU Cache
```typescript
// src/slack/cache.ts
import { LRUCache } from 'lru-cache';

export class SlackCache {
  private channels: LRUCache<string, any>;
  private users: LRUCache<string, any>;

  constructor(ttl: number = 300000) { // 5 minutes
    const options = { max: 100, ttl };
    this.channels = new LRUCache(options);
    this.users = new LRUCache(options);
  }

  async getChannels(fetcher: () => Promise<any>): Promise<any> {
    const key = 'all_channels';
    if (this.channels.has(key)) {
      return this.channels.get(key);
    }
    const data = await fetcher();
    this.channels.set(key, data);
    return data;
  }

  async getUsers(fetcher: () => Promise<any>): Promise<any> {
    const key = 'all_users';
    if (this.users.has(key)) {
      return this.users.get(key);
    }
    const data = await fetcher();
    this.users.set(key, data);
    return data;
  }

  invalidate(type?: 'channels' | 'users' | 'messages'): void {
    if (!type || type === 'channels') this.channels.clear();
    if (!type || type === 'users') this.users.clear();
  }
}
```

---

## 7. Phased Refactoring Tasks

### Phase 1: Foundation (Week 1)
**Priority: HIGH | Risk: LOW | Hours: 8**

- [ ] **Task 1.1**: Set up project structure (1 hour)
  ```bash
  npm init
  npm install dependencies
  mkdir -p src/{tools,resources,prompts,types,utils}
  ```

- [ ] **Task 1.2**: Extract SlackClient to separate file (2 hours)
  - Move class to src/slack-client.ts
  - Add proper exports/imports
  - Maintain backward compatibility

- [ ] **Task 1.3**: Add rate limiting (3 hours)
  ```typescript
  import PQueue from 'p-queue';

  class SlackClient {
    private queue: PQueue;

    constructor(token: string) {
      this.queue = new PQueue({
        concurrency: 1,
        interval: 3000, // 3 seconds
        intervalCap: 20  // 20 requests per interval
      });
    }
  }
  ```

- [ ] **Task 1.4**: Implement retry logic (2 hours)
  ```typescript
  async handleRateLimit(error: any): Promise<void> {
    if (error.response?.status === 429) {
      const retryAfter = parseInt(error.response.headers['Retry-After'] || '30');
      await new Promise(resolve => setTimeout(resolve, retryAfter * 1000));
    }
  }
  ```

### Phase 2: McpServer Migration (Week 2)
**Priority: MEDIUM | Risk: LOW | Hours: 12**

- [ ] **Task 2.1**: Convert to McpServer class (4 hours)
- [ ] **Task 2.2**: Implement Zod schemas (3 hours)
- [ ] **Task 2.3**: Modularize tools (3 hours)
- [ ] **Task 2.4**: Add comprehensive logging (2 hours)

### Phase 3: New Features (Week 3)
**Priority: LOW | Risk: LOW | Hours: 8**

- [ ] **Task 3.1**: Add Resources (3 hours)
  ```typescript
  server.registerResource(
    "channel",
    new ResourceTemplate("slack://channel/{channelId}"),
    async (uri, { channelId }) => { /* ... */ }
  );
  ```

- [ ] **Task 3.2**: Add Prompts (2 hours)
  ```typescript
  server.registerPrompt(
    "daily_standup",
    { /* schema */ },
    ({ channel, updates }) => { /* ... */ }
  );
  ```

- [ ] **Task 3.3**: Add Notifications (3 hours)

### Phase 4: Testing & Documentation (Week 4)
**Priority: HIGH | Risk: LOW | Hours: 10**

- [ ] **Task 4.1**: Unit tests for SlackClient (4 hours)
- [ ] **Task 4.2**: Integration tests for tools (3 hours)
- [ ] **Task 4.3**: API documentation (2 hours)
- [ ] **Task 4.4**: Performance testing (1 hour)

---

## 6. Migration Script Examples

### Script 1: Convert Tool Registration
```bash
#!/bin/bash
# migrate-tools.sh

# Create backup
cp src/index.ts src/index.ts.backup

# Extract tool definitions
node scripts/extract-tools.js

# Generate new tool files
node scripts/generate-tool-modules.js

# Update imports
node scripts/update-imports.js
```

### Script 2: Add Zod Validation
```typescript
// scripts/add-zod-schemas.ts
import { z } from 'zod';

const schemas = {
  listChannels: z.object({
    limit: z.number().min(1).max(200).default(100),
    cursor: z.string().optional()
  }),
  postMessage: z.object({
    channel_id: z.string().regex(/^C[A-Z0-9]+$/),
    text: z.string().min(1).max(40000)
  })
};
```

---

## 9. Enhanced Testing Strategy

### Test Configuration
```typescript
// vitest.config.ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    setupFiles: ['./test/setup.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov', 'html'],
      exclude: ['node_modules', 'dist', 'test'],
      thresholds: {
        branches: 80,
        functions: 80,
        lines: 80,
        statements: 80
      }
    },
    testTimeout: 10000,
    hookTimeout: 10000
  }
});
```

### Mock Slack Server for Integration Tests
```typescript
// test/mocks/slack-server.ts
import express, { Application } from 'express';
import { Server } from 'http';

export class MockSlackServer {
  private app: Application;
  private server?: Server;
  private requestCount = 0;
  private rateLimitAfter = 10;

  constructor() {
    this.app = express();
    this.app.use(express.json());
    this.setupRoutes();
  }

  private setupRoutes() {
    // Rate limiting middleware
    this.app.use((req, res, next) => {
      this.requestCount++;
      if (this.requestCount > this.rateLimitAfter) {
        res.status(429).set('Retry-After', '5').json({
          ok: false,
          error: 'rate_limited'
        });
        return;
      }
      next();
    });

    // Auth test endpoint
    this.app.post('/api/auth.test', (req, res) => {
      res.json({
        ok: true,
        url: 'https://test.slack.com/',
        team: 'Test Team',
        user: 'test-bot',
        team_id: 'T123456',
        user_id: 'U123456',
        bot_id: 'B123456'
      });
    });

    // Conversations list
    this.app.post('/api/conversations.list', (req, res) => {
      res.json({
        ok: true,
        channels: [
          {
            id: 'C123456',
            name: 'general',
            is_channel: true,
            is_member: true,
            num_members: 10
          },
          {
            id: 'C789012',
            name: 'random',
            is_channel: true,
            is_member: false,
            num_members: 5
          }
        ],
        response_metadata: {
          next_cursor: ''
        }
      });
    });

    // Chat post message
    this.app.post('/api/chat.postMessage', (req, res) => {
      const { channel, text, thread_ts } = req.body;

      if (!channel || !text) {
        res.json({
          ok: false,
          error: 'missing_required_field'
        });
        return;
      }

      res.json({
        ok: true,
        channel,
        ts: '1234567890.123456',
        message: {
          text,
          ts: '1234567890.123456',
          thread_ts
        }
      });
    });

    // Error scenarios
    this.app.post('/api/error/:type', (req, res) => {
      const errorTypes: Record<string, any> = {
        channel_not_found: {
          ok: false,
          error: 'channel_not_found'
        },
        not_in_channel: {
          ok: false,
          error: 'not_in_channel'
        },
        invalid_auth: {
          ok: false,
          error: 'invalid_auth'
        }
      };

      const error = errorTypes[req.params.type] || {
        ok: false,
        error: 'unknown_error'
      };

      res.status(error.error === 'invalid_auth' ? 401 : 200).json(error);
    });
  }

  async start(port = 3456): Promise<string> {
    return new Promise((resolve) => {
      this.server = this.app.listen(port, () => {
        resolve(`http://localhost:${port}`);
      });
    });
  }

  async stop(): Promise<void> {
    return new Promise((resolve) => {
      if (this.server) {
        this.server.close(() => resolve());
      } else {
        resolve();
      }
    });
  }

  resetRequestCount(): void {
    this.requestCount = 0;
  }
}
```

### Unit Test Examples
```typescript
// test/unit/slack-client.test.ts
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { SlackClient } from '../../src/slack/client';
import { MockSlackServer } from '../mocks/slack-server';

describe('SlackClient', () => {
  let mockServer: MockSlackServer;
  let serverUrl: string;
  let client: SlackClient;

  beforeEach(async () => {
    mockServer = new MockSlackServer();
    serverUrl = await mockServer.start();
    // Override Slack API URL with mock server
    process.env.SLACK_API_URL = serverUrl;
    client = new SlackClient('xoxb-test-token');
  });

  afterEach(async () => {
    await mockServer.stop();
    delete process.env.SLACK_API_URL;
  });

  describe('Rate Limiting', () => {
    it('should handle rate limits with retry', async () => {
      // Trigger rate limit by making many requests
      const promises = Array(15).fill(null).map(() =>
        client.listChannels().catch(e => e)
      );

      const results = await Promise.all(promises);
      const errors = results.filter(r => r instanceof Error);

      expect(errors.length).toBeGreaterThan(0);
      expect(errors[0].message).toContain('rate');
    });

    it('should respect Retry-After header', async () => {
      const startTime = Date.now();

      // Make requests until rate limited
      for (let i = 0; i < 15; i++) {
        try {
          await client.listChannels();
        } catch (error) {
          // Should wait at least 5 seconds (from Retry-After)
          const elapsed = Date.now() - startTime;
          expect(elapsed).toBeGreaterThanOrEqual(5000);
          break;
        }
      }
    });
  });

  describe('Message Posting', () => {
    it('should sanitize messages by default', async () => {
      const spy = vi.spyOn(client as any, 'postMessage');

      await client.postMessage('C123456', 'Hello <!channel>');

      expect(spy).toHaveBeenCalledWith(
        'C123456',
        'Hello &lt;!channel&gt;',
        undefined
      );
    });

    it('should enforce message length limits', async () => {
      const longMessage = 'a'.repeat(50000);
      const result = await client.postMessage('C123456', longMessage);

      expect(result.message.text.length).toBeLessThanOrEqual(40000);
      expect(result.message.text.endsWith('...')).toBe(true);
    });
  });

  describe('Caching', () => {
    it('should cache channel list', async () => {
      const spy = vi.spyOn(mockServer as any, 'app.post');

      // First call - should hit API
      await client.listChannels();
      expect(spy).toHaveBeenCalledTimes(1);

      // Second call - should use cache
      await client.listChannels();
      expect(spy).toHaveBeenCalledTimes(1);
    });

    it('should invalidate cache when requested', async () => {
      await client.listChannels();

      client.invalidateCache('channels');

      const spy = vi.spyOn(mockServer as any, 'app.post');
      await client.listChannels();

      expect(spy).toHaveBeenCalled();
    });
  });
});
```

### E2E MCP Protocol Tests
```typescript
// test/e2e/mcp-protocol.test.ts
import { spawn, ChildProcess } from 'child_process';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';

describe('MCP Protocol E2E', () => {
  let serverProcess: ChildProcess;
  let messageBuffer: string = '';

  beforeEach(() => {
    serverProcess = spawn('node', ['dist/index.js'], {
      env: {
        ...process.env,
        SLACK_BOT_TOKEN: 'xoxb-test-token',
        SLACK_TEAM_ID: 'T123456',
        SLACK_API_URL: 'http://localhost:3456' // Use mock server
      }
    });

    messageBuffer = '';
  });

  afterEach(() => {
    serverProcess.kill();
  });

  /**
   * MCP uses Content-Length framed messages, not newline-delimited JSON
   * Format: Content-Length: <length>\r\n\r\n<json-content>
   */
  const sendMCPRequest = (request: any): Promise<any> => {
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Timeout')), 5000);

      // Convert request to MCP frame format
      const jsonContent = JSON.stringify(request);
      const contentLength = Buffer.byteLength(jsonContent, 'utf8');
      const frame = `Content-Length: ${contentLength}\r\n\r\n${jsonContent}`;

      // Set up response handler
      const handleData = (data: Buffer) => {
        messageBuffer += data.toString();

        // Try to parse MCP frame from buffer
        const match = messageBuffer.match(/Content-Length: (\d+)\r\n\r\n(.*)/s);
        if (match) {
          const [, length, content] = match;
          const expectedLength = parseInt(length, 10);

          if (content.length >= expectedLength) {
            clearTimeout(timeout);
            serverProcess.stdout?.removeListener('data', handleData);

            try {
              const jsonResponse = content.substring(0, expectedLength);
              const response = JSON.parse(jsonResponse);
              messageBuffer = content.substring(expectedLength);
              resolve(response);
            } catch (e) {
              reject(e);
            }
          }
        }
      };

      serverProcess.stdout?.on('data', handleData);
      serverProcess.stdin?.write(frame);
    });
  };

  // Alternative: Use MCP CLI for testing
  const sendRequestViaCLI = async (request: any): Promise<any> => {
    const { execSync } = await import('child_process');

    const result = execSync(
      `echo '${JSON.stringify(request)}' | npx @modelcontextprotocol/cli inspect ./dist/index.js`,
      { encoding: 'utf8' }
    );

    return JSON.parse(result);
  };

  it('should handle initialization', async () => {
    const response = await sendMCPRequest({
      jsonrpc: '2.0',
      method: 'initialize',
      params: {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: {
          name: 'test-client',
          version: '1.0.0'
        }
      },
      id: 1
    });

    expect(response).toHaveProperty('result');
    expect(response.result).toHaveProperty('protocolVersion');
    expect(response.result.protocolVersion).toBe('2024-11-05');
  });

  it('should list available tools', async () => {
    // Initialize first
    await sendMCPRequest({
      jsonrpc: '2.0',
      method: 'initialize',
      params: {
        protocolVersion: '2024-11-05',
        capabilities: {}
      },
      id: 1
    });

    const response = await sendMCPRequest({
      jsonrpc: '2.0',
      method: 'tools/list',
      params: {},
      id: 2
    });

    expect(response.result).toHaveProperty('tools');
    expect(Array.isArray(response.result.tools)).toBe(true);
    expect(response.result.tools.length).toBeGreaterThan(0);

    const toolNames = response.result.tools.map((t: any) => t.name);
    expect(toolNames).toContain('slack_list_channels');
    expect(toolNames).toContain('slack_post_message');
  });

  it('should handle tool calls with mock server', async () => {
    // Start mock server
    const mockServer = new MockSlackServer();
    await mockServer.start();

    // Initialize
    await sendMCPRequest({
      jsonrpc: '2.0',
      method: 'initialize',
      params: {
        protocolVersion: '2024-11-05',
        capabilities: {}
      },
      id: 1
    });

    const response = await sendMCPRequest({
      jsonrpc: '2.0',
      method: 'tools/call',
      params: {
        name: 'slack_list_channels',
        arguments: {
          limit: 10
        }
      },
      id: 3
    });

    expect(response).toHaveProperty('result');
    expect(response.result).toHaveProperty('content');

    await mockServer.stop();
  });

  it('should handle invalid requests gracefully', async () => {
    const response = await sendMCPRequest({
      jsonrpc: '2.0',
      method: 'invalid_method',
      params: {},
      id: 999
    });

    expect(response).toHaveProperty('error');
    expect(response.error).toHaveProperty('code');
    expect(response.error).toHaveProperty('message');
  });
});
```

### Health Check Tests
```typescript
// test/unit/health.test.ts
import { describe, it, expect, vi } from 'vitest';
import { HealthChecker } from '../../src/utils/health';
import { WebClient } from '@slack/web-api';

describe('HealthChecker', () => {
  it('should report healthy when all checks pass', async () => {
    const mockClient = {
      auth: {
        test: vi.fn().mockResolvedValue({ ok: true })
      }
    } as unknown as WebClient;

    const checker = new HealthChecker();
    const health = await checker.getSystemHealth(mockClient);

    expect(health.status).toBe('healthy');
    expect(health.checks.slack).toBe(true);
    expect(health.checks.memory).toBe(true);
    expect(health.checks.uptime).toBe(true);
  });

  it('should report degraded when Slack fails', async () => {
    const mockClient = {
      auth: {
        test: vi.fn().mockRejectedValue(new Error('Auth failed'))
      }
    } as unknown as WebClient;

    const checker = new HealthChecker();
    const health = await checker.getSystemHealth(mockClient);

    expect(health.status).toBe('degraded');
    expect(health.checks.slack).toBe(false);
  });
});
```

---

## 8. Error Handling & Recovery

### Comprehensive Error Mapper
```typescript
// src/slack/errors.ts
export class SlackErrorHandler {
  private static errorMap = new Map<string, {
    message: string;
    recoverable: boolean;
    suggestedAction?: string;
  }>([
    ['channel_not_found', {
      message: 'The specified channel does not exist or has been deleted',
      recoverable: false,
      suggestedAction: 'Verify the channel ID is correct and the channel exists'
    }],
    ['not_in_channel', {
      message: 'Bot is not a member of this channel',
      recoverable: true,
      suggestedAction: 'Invite the bot to the channel using /invite @botname'
    }],
    ['rate_limited', {
      message: 'Rate limit exceeded',
      recoverable: true,
      suggestedAction: 'Wait for the cooldown period before retrying'
    }],
    ['invalid_auth', {
      message: 'Authentication token is invalid or expired',
      recoverable: false,
      suggestedAction: 'Generate a new bot token from your Slack app settings'
    }],
    ['missing_scope', {
      message: 'Bot lacks required permissions for this operation',
      recoverable: false,
      suggestedAction: 'Add required OAuth scopes in Slack app settings'
    }],
    ['message_too_long', {
      message: 'Message exceeds Slack\'s 40,000 character limit',
      recoverable: true,
      suggestedAction: 'Shorten the message or split into multiple messages'
    }],
    ['invalid_blocks', {
      message: 'Block Kit JSON is invalid',
      recoverable: true,
      suggestedAction: 'Validate blocks using Slack Block Kit Builder'
    }]
  ]);

  static handle(error: any): never {
    const errorCode = error?.data?.error || error?.error || 'unknown_error';
    const errorInfo = this.errorMap.get(errorCode) || {
      message: error.message || 'An unknown error occurred',
      recoverable: false
    };

    // Handle rate limiting with retry information
    if (errorCode === 'rate_limited') {
      const retryAfter = error?.headers?.['retry-after'] ||
                        error?.data?.retry_after || 30;
      throw new RateLimitError(
        `${errorInfo.message}. Retry after ${retryAfter} seconds`,
        retryAfter
      );
    }

    throw new SlackApiError(
      errorCode,
      errorInfo.message,
      errorInfo.recoverable,
      errorInfo.suggestedAction
    );
  }
}

export class SlackApiError extends Error {
  constructor(
    public code: string,
    message: string,
    public recoverable: boolean,
    public suggestedAction?: string
  ) {
    super(message);
    this.name = 'SlackApiError';
  }
}

export class RateLimitError extends Error {
  constructor(message: string, public retryAfter: number) {
    super(message);
    this.name = 'RateLimitError';
  }
}
```

### Automatic Retry Logic
```typescript
// src/utils/retry.ts
export class RetryManager {
  static async withRetry<T>(
    fn: () => Promise<T>,
    options: {
      maxAttempts?: number;
      initialDelay?: number;
      maxDelay?: number;
      factor?: number;
      onRetry?: (attempt: number, error: Error) => void;
    } = {}
  ): Promise<T> {
    const {
      maxAttempts = 3,
      initialDelay = 1000,
      maxDelay = 30000,
      factor = 2,
      onRetry
    } = options;

    let lastError: Error;
    let delay = initialDelay;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        return await fn();
      } catch (error: any) {
        lastError = error;

        // Don't retry non-recoverable errors
        if (error instanceof SlackApiError && !error.recoverable) {
          throw error;
        }

        // Handle rate limiting
        if (error instanceof RateLimitError) {
          delay = error.retryAfter * 1000;
        }

        if (attempt === maxAttempts) {
          break;
        }

        if (onRetry) {
          onRetry(attempt, error);
        }

        // Wait before retrying
        await new Promise(resolve => setTimeout(resolve, delay));

        // Exponential backoff
        delay = Math.min(delay * factor, maxDelay);
      }
    }

    throw lastError!;
  }
}
```

---

---

## 11. Build and Deployment Configuration

### NPM Scripts Update
```json
{
  "scripts": {
    "build": "tsc && shx chmod +x dist/index.js",
    "watch": "tsc --watch",
    "serve": "node dist/index.js",
    "dev": "tsx watch src/index.ts",
    "test": "vitest",
    "test:coverage": "vitest run --coverage",
    "lint": "eslint src/**/*.ts",
    "format": "prettier --write src/**/*.ts",
    "typecheck": "tsc --noEmit",
    "prepare": "npm run build"
  }
}
```

### GitHub Actions CI/CD
```yaml
# .github/workflows/ci.yml
name: CI
on: [push, pull_request]
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      - uses: actions/setup-node@v3
        with:
          node-version: '20'
      - run: npm ci
      - run: npm run typecheck
      - run: npm run lint
      - run: npm test
      - run: npm run build
```

---

## 9. Timeline with Milestones

### Week 1: Foundation (Sept 25 - Oct 1)
- **Day 1-2**: Project setup, configuration files ✅
- **Day 3-4**: SlackClient extraction and enhancement
- **Day 5**: Rate limiting and retry logic
- **Milestone**: Standalone SlackClient with robust error handling

### Week 2: Refactoring (Oct 2 - Oct 8)
- **Day 1-2**: McpServer migration
- **Day 3**: Zod schema integration
- **Day 4-5**: Tool modularization
- **Milestone**: Clean architecture with type-safe tools

### Week 3: Features (Oct 9 - Oct 15)
- **Day 1-2**: Resource implementation
- **Day 3**: Prompt templates
- **Day 4-5**: Notification system
- **Milestone**: Full MCP feature set implemented

### Week 4: Quality (Oct 16 - Oct 22)
- **Day 1-2**: Unit testing
- **Day 3**: Integration testing
- **Day 4**: Documentation
- **Day 5**: Performance optimization
- **Milestone**: Production-ready release

---

## 10. Risk Mitigation Strategies

| Risk | Probability | Impact | Mitigation |
|------|------------|--------|------------|
| Breaking existing functionality | Low | High | Incremental changes with tests |
| Rate limit issues | Medium | Medium | Implement queue management early |
| Authentication problems | Low | High | Validate tokens before operations |
| Large response handling | Medium | Low | Implement streaming/pagination |
| Type safety regressions | Low | Medium | Enable strict TypeScript checks |

---

## 11. Success Metrics

### Technical Metrics
- [ ] 100% TypeScript strict mode compliance
- [ ] 80%+ test coverage
- [ ] Zero runtime type errors
- [ ] <200ms average response time
- [ ] Successful handling of 429 rate limits

### Feature Metrics
- [ ] All 8 tools migrated to McpServer
- [ ] At least 2 resources implemented
- [ ] At least 3 prompt templates created
- [ ] Rate limiting with automatic retry
- [ ] Comprehensive error messages

### Documentation Metrics
- [ ] README with complete setup guide
- [ ] API documentation for all tools
- [ ] Troubleshooting guide with solutions
- [ ] Code comments for complex logic

---

## Appendix A: Quick Start Commands

```bash
# Initial setup
git clone <repo>
cd mcp-slack
npm install
cp .env.example .env
# Edit .env with your credentials

# Development
npm run dev        # Run with hot reload
npm run test      # Run tests
npm run lint      # Check code quality

# Production
npm run build     # Compile TypeScript
npm run serve     # Run production server

# MCP Client Testing
npx @modelcontextprotocol/cli inspect ./dist/index.js
```

---

## Appendix B: Slack API Best Practices

### From Official Documentation Research:

1. **Always use cursor-based pagination** for list methods
2. **Respect Retry-After headers** (typically 1-30 seconds)
3. **Batch operations** when possible to reduce API calls
4. **Use include_all_metadata sparingly** (increases response size)
5. **Cache user/channel data** for 5-10 minutes minimum
6. **Implement exponential backoff** for network errors
7. **Validate channel IDs** match pattern `C[A-Z0-9]+`
8. **Thread timestamps** must include microseconds (`.` separator)

---

**Document Status**: Local Development Tool v3.1 Complete
**Implementation Ready**: Yes - Focused on Local Use
**Estimated Total Hours**: 24 (simplified for local development)
**Recommended Team Size**: 1 developer

**Key Changes in v3.1 - Simplified for Local Development**:
- ✅ Fixed token validation using capability probes
- ✅ Fixed MCP protocol testing with Content-Length framing
- ✅ Removed Docker, Kubernetes, and production infrastructure
- ✅ Removed complex secrets management (uses .env files)
- ✅ Removed enterprise monitoring, health checks, and metrics
- ✅ Simplified logging to basic console output
- ✅ Uses official Slack SDK with built-in rate limiting
- ✅ Simple LRU cache for channels and users
- ✅ Fixed channel validation for private channels and DMs

**Focus**: Local Development Tool
**Complexity**: Minimal - Just what's needed
**Performance**: Relies on Slack SDK built-in optimizations

**Quick Start**:
1. `npm install`
2. Copy `.env.example` to `.env`
3. Add your Slack bot token
4. `npm run build && npm run serve`
5. Connect via MCP client