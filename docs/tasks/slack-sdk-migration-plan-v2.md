# Migration Plan: @slack/web-api SDK Integration

**Version**: 2.0.0
**Date**: September 25, 2025
**Current**: Raw fetch() calls (~260 lines)
**Target**: @slack/web-api v7.8.0 (~150 lines)

---

## Executive Summary

This document outlines the migration from raw Slack API fetch() calls to the official `@slack/web-api` SDK. The SDK provides **automatic rate limiting**, **built-in retries**, **type safety**, and **simplified pagination** - eliminating most of our custom implementation needs.

**Key Benefits**:
- ✅ Automatic rate limit handling with configurable retry policies
- ✅ Built-in pagination with async iterators
- ✅ Type-safe method signatures and responses
- ✅ Proper error handling with ErrorCode enum
- ✅ **Realistic code reduction: ~40-45%** (from 260 to ~150 lines)

---

## Required OAuth Scopes

Each Slack API method requires specific OAuth scopes. Ensure your Slack app has these permissions:

| Tool | Method | Required Scopes |
|------|--------|-----------------|
| `slack_list_channels` | conversations.list | `channels:read` |
| `slack_post_message` | chat.postMessage | `chat:write` |
| `slack_reply_to_thread` | chat.postMessage | `chat:write` |
| `slack_add_reaction` | reactions.add | `reactions:write` |
| `slack_get_channel_history` | conversations.history | `channels:history` |
| `slack_get_thread_replies` | conversations.replies | `channels:history` |
| `slack_get_users` | users.list | `users:read` |
| `slack_get_user_profile` | users.profile.get | `users:read`, `users.profile:read` |

**Additional Optional Scopes**:
- `groups:history` - For private channel access
- `im:history` - For direct message access
- `mpim:history` - For multi-person DM access

---

## SDK Feature Comparison

| Feature | Current Implementation | @slack/web-api SDK | Migration Effort |
|---------|----------------------|------------------|-----------------|
| **API Calls** | Raw fetch() with headers | `client.method()` pattern | Low |
| **Rate Limiting** | Manual 429 detection | Automatic with retry policies | Zero |
| **Retries** | Custom retry logic | Built-in with backoff | Zero |
| **Pagination** | Manual cursor management | `for await...of` async iteration | Low |
| **Error Handling** | Generic try/catch | ErrorCode enum with typed errors | Low |
| **Type Safety** | Manual interfaces | Full TypeScript support | Low |
| **Authentication** | Manual header setup | Token in constructor | Low |
| **Response Parsing** | Manual JSON parsing | Automatic with types | Zero |
| **Request Queue** | p-queue implementation | Built-in concurrency control | Zero |

---

## Migration Examples with Improved Type Safety

### Example 1: List Channels with Proper Types

#### Before (Current Implementation)
```typescript
async getChannels(limit: number = 100, cursor?: string): Promise<any> {
  const params = new URLSearchParams({
    types: "public_channel",
    exclude_archived: "true",
    limit: Math.min(limit, 200).toString(),
    team_id: process.env.SLACK_TEAM_ID!,
  });

  if (cursor) {
    params.append("cursor", cursor);
  }

  const response = await fetch(
    `https://slack.com/api/conversations.list?${params}`,
    { headers: this.botHeaders },
  );

  return response.json();
}
```

#### After (With SDK and Proper Types)
```typescript
import {
  WebClient,
  ConversationsListResponse,
  ConversationChannel
} from '@slack/web-api';

async getChannels(
  limit: number = 100,
  cursor?: string
): Promise<ConversationsListResponse> {
  return await this.client.conversations.list({
    types: "public_channel",
    exclude_archived: true,
    limit: Math.min(limit, 200),
    cursor,
    // team_id is optional with SDK
  }) as ConversationsListResponse;
}
```

### Example 2: Post Message with Enhanced Error Context

#### Before
```typescript
async postMessage(channel_id: string, text: string): Promise<any> {
  try {
    const response = await fetch("https://slack.com/api/chat.postMessage", {
      method: "POST",
      headers: this.botHeaders,
      body: JSON.stringify({
        channel: channel_id,
        text: text,
      }),
    });

    const result = await response.json();

    if (response.status === 429) {
      const retryAfter = response.headers.get('Retry-After');
      await new Promise(resolve => setTimeout(resolve, parseInt(retryAfter || '30') * 1000));
      return this.postMessage(channel_id, text);
    }

    return result;
  } catch (error) {
    console.error("Error posting message:", error);
    throw error;
  }
}
```

#### After (With Context Preservation)
```typescript
import {
  ErrorCode,
  ChatPostMessageResponse
} from '@slack/web-api';

async postMessage(
  channel_id: string,
  text: string
): Promise<ChatPostMessageResponse> {
  try {
    return await this.client.chat.postMessage({
      channel: channel_id,
      text: text,
    }) as ChatPostMessageResponse;
  } catch (error: any) {
    // Preserve context about the failed operation
    if (error.code === ErrorCode.PlatformError) {
      throw new Error(
        `Failed to post message to ${channel_id}: ${error.data?.error || 'Unknown error'}`
      );
    } else if (error.code === ErrorCode.RateLimitedError) {
      // SDK handles retry automatically - this is just for logging
      console.log(`Rate limited on channel ${channel_id}, auto-retrying in ${error.retryAfter}s`);
      throw error; // Re-throw to let SDK handle
    }
    // Add operation context for other errors
    throw new Error(`Unexpected error posting to ${channel_id}: ${error.message}`);
  }
}
```

### Example 3: Pagination with Type Guards

#### Before
```typescript
async getAllChannels(): Promise<any[]> {
  const allChannels = [];
  let cursor: string | undefined;

  do {
    const response = await this.getChannels(100, cursor);
    if (!response.ok) break;

    allChannels.push(...response.channels);
    cursor = response.response_metadata?.next_cursor;
  } while (cursor);

  return allChannels;
}
```

#### After (With Type Safety)
```typescript
import { ConversationChannel } from '@slack/web-api';

async getAllChannels(): Promise<ConversationChannel[]> {
  const allChannels: ConversationChannel[] = [];

  // Automatic pagination with type-safe async iteration
  for await (const page of this.client.paginate('conversations.list', {
    types: "public_channel",
    exclude_archived: true
  })) {
    // Type guard to ensure channels exists
    if ('channels' in page && Array.isArray(page.channels)) {
      allChannels.push(...page.channels as ConversationChannel[]);
    }
  }

  return allChannels;
}
```

### Example 4: Configuration with Environment Variables

#### Before
```typescript
class SlackClient {
  private queue: PQueue;

  constructor(token: string) {
    this.queue = new PQueue({
      concurrency: 1,
      interval: 3000,
      intervalCap: 20
    });

    this.botHeaders = {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    };
  }
}
```

#### After (With Configurable Options)
```typescript
import { WebClient, retryPolicies, LogLevel } from '@slack/web-api';

class SlackClient {
  private client: WebClient;

  constructor(token: string) {
    this.client = new WebClient(token, {
      // Configurable timeout
      timeout: parseInt(process.env.SLACK_TIMEOUT || '30000'),

      // Configurable retry policy
      retryConfig: process.env.SLACK_NO_RETRY === 'true'
        ? { retries: 0 }
        : retryPolicies.fiveRetriesInFiveMinutes,

      // Control concurrent requests
      maxRequestConcurrency: parseInt(process.env.SLACK_MAX_CONCURRENCY || '10'),

      // Configurable log level
      logLevel: process.env.LOG_LEVEL === 'debug'
        ? LogLevel.DEBUG
        : LogLevel.INFO
    });

    // Optional: Listen for rate limit events
    this.client.on(WebClientEvent.RATE_LIMITED, (numSeconds, { url }) => {
      console.log(`[Rate Limited] ${url} - retrying in ${numSeconds}s`);
    });
  }
}
```

---

## Complete Migration Code with Best Practices

### src/index.ts (Entry Point)
```typescript
#!/usr/bin/env node
import { config } from 'dotenv';
// Load environment variables once at entry point
config();

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { SlackClient } from './slack-client.js';
import { registerTools } from './tools/index.js';

async function main() {
  const token = process.env.SLACK_BOT_TOKEN;
  const teamId = process.env.SLACK_TEAM_ID;

  if (!token || !teamId) {
    console.error("Missing required environment variables");
    process.exit(1);
  }

  const server = new McpServer({
    name: "Slack MCP Server",
    version: "1.0.0"
  });

  const slackClient = new SlackClient(token, teamId);
  await registerTools(server, slackClient);

  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch(console.error);
```

### src/slack-client.ts (No dotenv here)
```typescript
import {
  WebClient,
  WebClientEvent,
  ErrorCode,
  retryPolicies,
  LogLevel,
  ConversationsListResponse,
  ChatPostMessageResponse,
  ReactionsAddResponse,
  ConversationsHistoryResponse,
  ConversationsRepliesResponse,
  UsersListResponse,
  UsersProfileGetResponse,
  ConversationChannel
} from '@slack/web-api';

export class SlackClient {
  private client: WebClient;
  private teamId: string;

  constructor(token: string, teamId: string) {
    this.teamId = teamId;

    this.client = new WebClient(token, {
      timeout: parseInt(process.env.SLACK_TIMEOUT || '30000'),
      retryConfig: process.env.SLACK_NO_RETRY === 'true'
        ? { retries: 0 }
        : retryPolicies.fiveRetriesInFiveMinutes,
      maxRequestConcurrency: parseInt(process.env.SLACK_MAX_CONCURRENCY || '10'),
      logLevel: process.env.LOG_LEVEL === 'debug' ? LogLevel.DEBUG : LogLevel.INFO
    });

    this.client.on(WebClientEvent.RATE_LIMITED, (numSeconds) => {
      console.log(`[Rate Limited] Auto-retrying in ${numSeconds} seconds`);
    });
  }

  async getChannels(limit = 100, cursor?: string): Promise<ConversationsListResponse> {
    const predefinedIds = process.env.SLACK_CHANNEL_IDS?.split(',');

    if (predefinedIds?.length) {
      const channels = await Promise.all(
        predefinedIds.map(id =>
          this.client.conversations.info({ channel: id.trim() })
        )
      );

      return {
        ok: true,
        channels: channels
          .map(r => r.channel)
          .filter((c): c is ConversationChannel => c !== undefined),
        response_metadata: { next_cursor: "" }
      } as ConversationsListResponse;
    }

    return this.client.conversations.list({
      types: "public_channel",
      exclude_archived: true,
      limit,
      cursor
    }) as Promise<ConversationsListResponse>;
  }

  async postMessage(channel: string, text: string): Promise<ChatPostMessageResponse> {
    try {
      return await this.client.chat.postMessage({
        channel,
        text
      }) as ChatPostMessageResponse;
    } catch (error: any) {
      if (error.code === ErrorCode.PlatformError) {
        throw new Error(`Failed to post to ${channel}: ${error.data?.error}`);
      }
      throw error;
    }
  }

  async postReply(
    channel: string,
    thread_ts: string,
    text: string
  ): Promise<ChatPostMessageResponse> {
    try {
      return await this.client.chat.postMessage({
        channel,
        thread_ts,
        text
      }) as ChatPostMessageResponse;
    } catch (error: any) {
      if (error.code === ErrorCode.PlatformError) {
        throw new Error(`Failed to reply to thread in ${channel}: ${error.data?.error}`);
      }
      throw error;
    }
  }

  async addReaction(
    channel: string,
    timestamp: string,
    name: string
  ): Promise<ReactionsAddResponse> {
    try {
      return await this.client.reactions.add({
        channel,
        timestamp,
        name
      }) as ReactionsAddResponse;
    } catch (error: any) {
      if (error.code === ErrorCode.PlatformError) {
        throw new Error(`Failed to add reaction ${name}: ${error.data?.error}`);
      }
      throw error;
    }
  }

  async getChannelHistory(
    channel: string,
    limit = 10
  ): Promise<ConversationsHistoryResponse> {
    return this.client.conversations.history({
      channel,
      limit
    }) as Promise<ConversationsHistoryResponse>;
  }

  async getThreadReplies(
    channel: string,
    ts: string
  ): Promise<ConversationsRepliesResponse> {
    return this.client.conversations.replies({
      channel,
      ts
    }) as Promise<ConversationsRepliesResponse>;
  }

  async getUsers(limit = 100, cursor?: string): Promise<UsersListResponse> {
    return this.client.users.list({
      limit,
      cursor
    }) as Promise<UsersListResponse>;
  }

  async getUserProfile(user: string): Promise<UsersProfileGetResponse> {
    return this.client.users.profile.get({
      user,
      include_labels: true
    }) as Promise<UsersProfileGetResponse>;
  }

  // Helper: Get all channels with pagination and type safety
  async *getAllChannels(): AsyncGenerator<ConversationChannel> {
    for await (const page of this.client.paginate('conversations.list', {
      types: "public_channel",
      exclude_archived: true
    })) {
      if ('channels' in page && Array.isArray(page.channels)) {
        for (const channel of page.channels as ConversationChannel[]) {
          yield channel;
        }
      }
    }
  }
}
```

### Improved MCP Response Format
```typescript
// src/tools/channels.ts
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { SlackClient } from "../slack-client.js";

export function registerChannelTools(server: McpServer, client: SlackClient) {
  server.registerTool(
    "slack_list_channels",
    {
      title: "List Slack Channels",
      description: "List public channels with pagination",
      inputSchema: {
        limit: z.number().min(1).max(200).default(100),
        cursor: z.string().optional()
      }
    },
    async ({ limit, cursor }) => {
      const response = await client.getChannels(limit, cursor);

      // Return structured response with metadata
      return {
        content: [{
          type: "text",
          text: `Found ${response.channels?.length || 0} channels`,
          // Include structured data for better processing
          data: {
            channels: response.channels,
            hasMore: !!response.response_metadata?.next_cursor,
            nextCursor: response.response_metadata?.next_cursor
          }
        }]
      };
    }
  );
}
```

---

## Testing Strategy

### Unit Tests with Mocks

```typescript
// test/slack-client.test.ts
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { SlackClient } from '../src/slack-client';
import { ErrorCode } from '@slack/web-api';

// Mock the WebClient
vi.mock('@slack/web-api', () => ({
  WebClient: vi.fn().mockImplementation(() => ({
    conversations: {
      list: vi.fn(),
      info: vi.fn(),
      history: vi.fn(),
      replies: vi.fn()
    },
    chat: {
      postMessage: vi.fn()
    },
    reactions: {
      add: vi.fn()
    },
    users: {
      list: vi.fn(),
      profile: {
        get: vi.fn()
      }
    },
    on: vi.fn()
  })),
  WebClientEvent: {
    RATE_LIMITED: 'rate_limited'
  },
  ErrorCode: {
    PlatformError: 'slack_webapi_platform_error',
    RateLimitedError: 'slack_webapi_rate_limited_error'
  },
  retryPolicies: {
    fiveRetriesInFiveMinutes: {}
  },
  LogLevel: {
    INFO: 'info',
    DEBUG: 'debug'
  }
}));

describe('SlackClient', () => {
  let client: SlackClient;

  beforeEach(() => {
    client = new SlackClient('test-token', 'T123456');
  });

  it('should handle rate limiting correctly', async () => {
    const mockClient = (client as any).client;

    mockClient.chat.postMessage.mockRejectedValueOnce({
      code: ErrorCode.RateLimitedError,
      retryAfter: 5
    });

    await expect(client.postMessage('#test', 'Hello'))
      .rejects.toThrow();
  });

  it('should preserve error context', async () => {
    const mockClient = (client as any).client;

    mockClient.chat.postMessage.mockRejectedValueOnce({
      code: ErrorCode.PlatformError,
      data: { error: 'channel_not_found' }
    });

    await expect(client.postMessage('#invalid', 'Hello'))
      .rejects.toThrow('Failed to post to #invalid: channel_not_found');
  });

  it('should handle pagination correctly', async () => {
    const mockClient = (client as any).client;

    mockClient.conversations.list.mockResolvedValueOnce({
      ok: true,
      channels: [{ id: 'C1', name: 'general' }],
      response_metadata: { next_cursor: 'abc123' }
    });

    const response = await client.getChannels(1);
    expect(response.channels).toHaveLength(1);
    expect(response.response_metadata?.next_cursor).toBe('abc123');
  });
});
```

### Integration Tests

```typescript
// test/integration/slack-api.test.ts
import { describe, it, expect } from 'vitest';
import { SlackClient } from '../../src/slack-client';

// Skip in CI, run locally with real credentials
describe.skipIf(!process.env.SLACK_TEST_TOKEN)('Slack API Integration', () => {
  const client = new SlackClient(
    process.env.SLACK_TEST_TOKEN!,
    process.env.SLACK_TEST_TEAM_ID!
  );

  it('should list channels', async () => {
    const response = await client.getChannels(5);
    expect(response.ok).toBe(true);
    expect(response.channels).toBeDefined();
  });

  it('should handle pagination', async () => {
    const channels: any[] = [];

    for await (const channel of client.getAllChannels()) {
      channels.push(channel);
      if (channels.length >= 10) break;
    }

    expect(channels.length).toBeGreaterThan(0);
  });
});
```

---

## Configuration Options

### Environment Variables
```env
# Required
SLACK_BOT_TOKEN=xoxb-your-bot-token
SLACK_TEAM_ID=T0123456789

# Optional
SLACK_CHANNEL_IDS=C01234567,C89012345  # Limit to specific channels
SLACK_TIMEOUT=30000                    # Request timeout in ms (default: 30000)
SLACK_NO_RETRY=false                   # Disable automatic retries (default: false)
SLACK_MAX_CONCURRENCY=10               # Max concurrent requests (default: 10)
LOG_LEVEL=info                         # info or debug (default: info)

# Testing
SLACK_TEST_TOKEN=xoxb-test-token       # For integration tests
SLACK_TEST_TEAM_ID=T9876543210         # For integration tests
```

---

## Performance Monitoring

```typescript
// src/utils/metrics.ts
export class MetricsCollector {
  private apiCallDurations: Map<string, number[]> = new Map();
  private rateLimitHits = 0;

  recordApiCall(method: string, duration: number) {
    if (!this.apiCallDurations.has(method)) {
      this.apiCallDurations.set(method, []);
    }
    this.apiCallDurations.get(method)!.push(duration);
  }

  recordRateLimit() {
    this.rateLimitHits++;
  }

  getStats() {
    const stats: any = {
      rateLimitHits: this.rateLimitHits,
      apiCalls: {}
    };

    for (const [method, durations] of this.apiCallDurations) {
      stats.apiCalls[method] = {
        count: durations.length,
        avgDuration: durations.reduce((a, b) => a + b, 0) / durations.length,
        maxDuration: Math.max(...durations),
        minDuration: Math.min(...durations)
      };
    }

    return stats;
  }
}
```

---

## Dependency Changes

### Remove
```json
{
  "p-queue": "^8.0.0"  // No longer needed - SDK has built-in concurrency control
}
```

### Required Dependencies
```json
{
  "@modelcontextprotocol/sdk": "1.0.1",
  "@slack/web-api": "^7.8.0",
  "dotenv": "^16.4.0",
  "zod": "^3.23.0"
}
```

### Development Dependencies
```json
{
  "@types/node": "^22",
  "typescript": "^5.6.2",
  "vitest": "^1.0.0",
  "@vitest/ui": "^1.0.0",
  "eslint": "^8.57.0",
  "@typescript-eslint/parser": "^6.0.0",
  "@typescript-eslint/eslint-plugin": "^6.0.0",
  "prettier": "^3.2.0",
  "tsx": "^4.0.0",
  "shx": "^0.3.4"
}
```

---

## Benefits Analysis (Revised)

### 1. **Code Reduction**
- **Before**: ~260 lines in SlackClient
- **After**: ~150 lines with SDK
- **Realistic Savings**: 40-45% reduction

### 2. **Error Handling**
- **Before**: Generic error catching, manual retry logic
- **After**: Typed ErrorCode enum, automatic retries, context preservation

### 3. **Rate Limiting**
- **Before**: Manual queue management, custom retry logic
- **After**: Automatic with configurable policies, event monitoring

### 4. **Type Safety**
- **Before**: `any` types, manual interfaces
- **After**: Full TypeScript support with proper return types

### 5. **Maintenance**
- **Before**: Keep up with API changes manually
- **After**: SDK updates handle API evolution

### 6. **Performance**
- **Before**: No metrics or monitoring
- **After**: Built-in events, custom metrics collection

---

## Backward Compatibility Strategy

### Feature Flags
```typescript
// src/config.ts
export const config = {
  useNewSdk: process.env.USE_NEW_SDK !== 'false',

  // Gradual rollout percentages
  rollout: {
    listChannels: parseFloat(process.env.SDK_ROLLOUT_LIST || '100'),
    postMessage: parseFloat(process.env.SDK_ROLLOUT_POST || '100'),
    // ... other methods
  }
};

// Usage in tools
if (config.useNewSdk && Math.random() * 100 < config.rollout.listChannels) {
  return await newClient.getChannels();
} else {
  return await oldClient.getChannels();
}
```

### Response Format Consistency
```typescript
// Ensure same response format during migration
function normalizeResponse(sdkResponse: any): MCPResponse {
  // Keep the same structure that MCP clients expect
  return {
    content: [{
      type: "text",
      text: JSON.stringify(sdkResponse)
    }]
  };
}
```

---

## Risk Assessment (Updated)

| Risk | Probability | Impact | Mitigation |
|------|------------|--------|------------|
| SDK bugs | Low | Medium | Well-tested SDK with 5M+ weekly downloads |
| API changes | Low | Low | SDK abstracts API changes |
| Performance regression | Very Low | Low | SDK is optimized, add monitoring |
| Learning curve | Low | Low | Excellent documentation |
| Breaking MCP interface | Low | High | Maintain response format, use feature flags |
| Missing OAuth scopes | Medium | High | Document and verify all required scopes |

---

## Step-by-Step Migration Checklist

### Phase 1: Setup (30 minutes)
- [ ] Install @slack/web-api package
- [ ] Move dotenv config to entry point only
- [ ] Update imports in slack-client.ts
- [ ] Initialize WebClient with token
- [ ] Configure retry policies and environment options

### Phase 2: Method Migration with Types (3 hours)
- [ ] Add proper TypeScript return types for all methods
- [ ] Migrate getChannels() with ConversationsListResponse
- [ ] Migrate postMessage() with error context preservation
- [ ] Migrate postReply() with ChatPostMessageResponse
- [ ] Migrate addReaction() with ReactionsAddResponse
- [ ] Migrate getChannelHistory() with ConversationsHistoryResponse
- [ ] Migrate getThreadReplies() with ConversationsRepliesResponse
- [ ] Migrate getUsers() with UsersListResponse
- [ ] Migrate getUserProfile() with UsersProfileGetResponse

### Phase 3: Error Handling & Monitoring (1.5 hours)
- [ ] Import ErrorCode enum
- [ ] Add context to all error messages
- [ ] Add event listeners for rate limiting
- [ ] Implement metrics collection
- [ ] Test error scenarios

### Phase 4: Testing (2 hours)
- [ ] Create unit tests with mocks
- [ ] Create integration test suite
- [ ] Test each method individually
- [ ] Test rate limiting behavior
- [ ] Test pagination with type guards
- [ ] Test error handling and context

### Phase 5: Documentation & Cleanup (1 hour)
- [ ] Verify all OAuth scopes in Slack app
- [ ] Update environment variable documentation
- [ ] Implement feature flags for gradual rollout
- [ ] Remove p-queue dependency
- [ ] Remove manual retry logic
- [ ] Update README with new configuration options

---

## Conclusion

Migration to `@slack/web-api` SDK will:
1. **Reduce code complexity** by 40-45% (realistic estimate)
2. **Eliminate custom rate limiting** code
3. **Provide automatic retries** with exponential backoff
4. **Add full type safety** with proper return types
5. **Simplify pagination** with async iterators
6. **Improve error messages** with operation context
7. **Enable performance monitoring** through events

**Total Migration Time**: ~8 hours (revised estimate)
**Risk Level**: Low to Medium
**Recommendation**: Proceed with migration using feature flags for safety

---

**Document Status**: Complete (v2.0.0 - Revised based on review feedback)
**Next Step**: Verify OAuth scopes, then begin Phase 1 implementation
**Estimated ROI**: High (reduced maintenance, increased reliability, better observability)