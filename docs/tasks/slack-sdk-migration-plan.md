# Migration Plan: @slack/web-api SDK Integration

**Version**: 1.0.0
**Date**: September 25, 2025
**Current**: Raw fetch() calls
**Target**: @slack/web-api v7.8.0

---

## Executive Summary

This document outlines the migration from raw Slack API fetch() calls to the official `@slack/web-api` SDK. The SDK provides **automatic rate limiting**, **built-in retries**, **type safety**, and **simplified pagination** - eliminating most of our custom implementation needs.

**Key Benefits**:
- ✅ Automatic rate limit handling with configurable retry policies
- ✅ Built-in pagination with async iterators
- ✅ Type-safe method signatures and responses
- ✅ Proper error handling with ErrorCode enum
- ✅ Reduced code complexity (~50% less code)

---

## SDK Feature Comparison

| Feature | Current Implementation | @slack/web-api SDK | Migration Effort |
|---------|----------------------|------------------|-----------------|
| **API Calls** | Raw fetch() with headers | `client.method()` pattern | Low |
| **Rate Limiting** | Manual 429 detection | Automatic with retry policies | Zero |
| **Retries** | Custom retry logic | Built-in with backoff | Zero |
| **Pagination** | Manual cursor management | `for await...of` async iteration | Low |
| **Error Handling** | Generic try/catch | ErrorCode enum with typed errors | Low |
| **Type Safety** | Manual interfaces | Full TypeScript support | Zero |
| **Authentication** | Manual header setup | Token in constructor | Low |
| **Response Parsing** | Manual JSON parsing | Automatic with types | Zero |
| **Request Queue** | p-queue implementation | Built-in concurrency control | Zero |

---

## Migration Examples

### Example 1: List Channels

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

#### After (With SDK)
```typescript
import { WebClient, WebAPICallResult } from '@slack/web-api';

interface ConversationsListResult extends WebAPICallResult {
  channels: Array<any>;
  response_metadata?: { next_cursor?: string };
}

async getChannels(limit: number = 100, cursor?: string): Promise<ConversationsListResult> {
  return await this.client.conversations.list({
    types: "public_channel",
    exclude_archived: true,
    limit: Math.min(limit, 200),
    cursor,
    team_id: process.env.SLACK_TEAM_ID // Optional with SDK
  });
}
```

### Example 2: Post Message with Error Handling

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
      // Manual retry logic needed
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

#### After
```typescript
import { ErrorCode } from '@slack/web-api';

async postMessage(channel_id: string, text: string) {
  try {
    return await this.client.chat.postMessage({
      channel: channel_id,
      text: text,
    });
  } catch (error: any) {
    if (error.code === ErrorCode.PlatformError) {
      console.error("Slack API error:", error.data);
    } else if (error.code === ErrorCode.RateLimitedError) {
      // SDK handles retry automatically - this is just for logging
      console.log(`Rate limited, will retry in ${error.retryAfter} seconds`);
    }
    throw error;
  }
}
```

### Example 3: Pagination with Async Iteration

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

#### After
```typescript
async getAllChannels(): Promise<any[]> {
  const allChannels = [];

  // Automatic pagination with async iteration
  for await (const page of this.client.paginate('conversations.list', {
    types: "public_channel",
    exclude_archived: true
  })) {
    allChannels.push(...page.channels);
  }

  return allChannels;
}
```

### Example 4: Rate Limit Configuration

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

  async makeRequest(url: string, options: any) {
    return this.queue.add(async () => {
      const response = await fetch(url, options);
      // Handle rate limits manually
      return response;
    });
  }
}
```

#### After
```typescript
import { WebClient, retryPolicies } from '@slack/web-api';

class SlackClient {
  private client: WebClient;

  constructor(token: string) {
    this.client = new WebClient(token, {
      // Automatic retry with built-in policies
      retryConfig: retryPolicies.fiveRetriesInFiveMinutes,

      // Or disable automatic retries for custom handling
      // rejectRateLimitedCalls: true,

      // Control concurrent requests
      maxRequestConcurrency: 5,

      // Log rate limit events
      logLevel: LogLevel.INFO
    });

    // Optional: Listen for rate limit events
    this.client.on(WebClientEvent.RATE_LIMITED, (numSeconds, { url }) => {
      console.log(`Rate limited on ${url}, retrying in ${numSeconds}s`);
    });
  }
}
```

---

## Complete Migration Code

### New SlackClient with SDK

```typescript
// src/slack-client.ts
import {
  WebClient,
  WebClientEvent,
  ErrorCode,
  retryPolicies,
  LogLevel
} from '@slack/web-api';
import { config } from 'dotenv';

config();

export class SlackClient {
  private client: WebClient;
  private teamId: string;

  constructor(token: string, teamId: string) {
    this.teamId = teamId;

    this.client = new WebClient(token, {
      // Automatic retry configuration
      retryConfig: retryPolicies.fiveRetriesInFiveMinutes,

      // Concurrency control
      maxRequestConcurrency: 10,

      // Logging
      logLevel: process.env.LOG_LEVEL === 'debug' ? LogLevel.DEBUG : LogLevel.INFO
    });

    // Event listeners
    this.client.on(WebClientEvent.RATE_LIMITED, (numSeconds) => {
      console.log(`Rate limited, auto-retrying in ${numSeconds} seconds`);
    });
  }

  async getChannels(limit = 100, cursor?: string) {
    const predefinedIds = process.env.SLACK_CHANNEL_IDS?.split(',');

    if (predefinedIds?.length) {
      // Fetch specific channels
      const channels = await Promise.all(
        predefinedIds.map(id =>
          this.client.conversations.info({ channel: id.trim() })
        )
      );

      return {
        ok: true,
        channels: channels.map(r => r.channel).filter(Boolean),
        response_metadata: { next_cursor: "" }
      };
    }

    // List all public channels
    return this.client.conversations.list({
      types: "public_channel",
      exclude_archived: true,
      limit,
      cursor
    });
  }

  async postMessage(channel: string, text: string) {
    return this.client.chat.postMessage({ channel, text });
  }

  async postReply(channel: string, thread_ts: string, text: string) {
    return this.client.chat.postMessage({
      channel,
      thread_ts,
      text
    });
  }

  async addReaction(channel: string, timestamp: string, name: string) {
    return this.client.reactions.add({
      channel,
      timestamp,
      name
    });
  }

  async getChannelHistory(channel: string, limit = 10) {
    return this.client.conversations.history({
      channel,
      limit
    });
  }

  async getThreadReplies(channel: string, ts: string) {
    return this.client.conversations.replies({
      channel,
      ts
    });
  }

  async getUsers(limit = 100, cursor?: string) {
    return this.client.users.list({
      limit,
      cursor,
      team_id: this.teamId // Optional with SDK
    });
  }

  async getUserProfile(user: string) {
    return this.client.users.profile.get({
      user,
      include_labels: true
    });
  }

  // New helper: Get all channels with pagination
  async *getAllChannels() {
    for await (const page of this.client.paginate('conversations.list', {
      types: "public_channel",
      exclude_archived: true
    })) {
      yield* page.channels;
    }
  }
}
```

---

## Dependency Changes

### Remove
```json
{
  "p-queue": "^8.0.0"  // No longer needed - SDK has built-in queue
}
```

### Keep/Add
```json
{
  "@slack/web-api": "^7.8.0",  // Core SDK
  "@slack/types": "^2.14.0",   // Type definitions (auto-installed)
  "dotenv": "^16.4.0",         // Environment management
  "zod": "^3.23.0"             // Schema validation for MCP
}
```

---

## Benefits Analysis

### 1. **Code Reduction**
- **Before**: ~380 lines in SlackClient
- **After**: ~150 lines with SDK
- **Savings**: 60% reduction

### 2. **Error Handling**
- **Before**: Generic error catching, manual retry logic
- **After**: Typed ErrorCode enum, automatic retries

### 3. **Rate Limiting**
- **Before**: Manual queue management, custom retry logic
- **After**: Automatic with configurable policies

### 4. **Type Safety**
- **Before**: `any` types, manual interfaces
- **After**: Full TypeScript support with method signatures

### 5. **Maintenance**
- **Before**: Keep up with API changes manually
- **After**: SDK updates handle API evolution

---

## Risk Assessment

| Risk | Probability | Impact | Mitigation |
|------|------------|--------|------------|
| SDK bugs | Low | Medium | Well-tested, widely used SDK |
| API changes | Low | Low | SDK abstracts API changes |
| Performance | Very Low | Low | SDK is optimized |
| Learning curve | Low | Low | Excellent documentation |
| Breaking changes | Very Low | Medium | Pin SDK version |

---

## Step-by-Step Migration Checklist

### Phase 1: Setup (30 minutes)
- [ ] Install @slack/web-api package
- [ ] Update imports in slack-client.ts
- [ ] Initialize WebClient with token
- [ ] Configure retry policies

### Phase 2: Method Migration (2 hours)
- [ ] Migrate getChannels()
- [ ] Migrate postMessage()
- [ ] Migrate postReply()
- [ ] Migrate addReaction()
- [ ] Migrate getChannelHistory()
- [ ] Migrate getThreadReplies()
- [ ] Migrate getUsers()
- [ ] Migrate getUserProfile()

### Phase 3: Error Handling (1 hour)
- [ ] Import ErrorCode enum
- [ ] Update error handling blocks
- [ ] Add event listeners
- [ ] Test error scenarios

### Phase 4: Testing (1 hour)
- [ ] Test each method individually
- [ ] Test rate limiting behavior
- [ ] Test pagination
- [ ] Test error handling

### Phase 5: Cleanup (30 minutes)
- [ ] Remove p-queue dependency
- [ ] Remove manual retry logic
- [ ] Update documentation
- [ ] Clean up unused code

---

## Code Snippets for Testing

### Test Rate Limiting
```typescript
// Test automatic retry behavior
async function testRateLimit() {
  const client = new SlackClient(token, teamId);

  // Fire many requests rapidly
  const promises = Array(50).fill(null).map((_, i) =>
    client.postMessage('#test', `Message ${i}`)
  );

  // SDK will handle rate limiting automatically
  const results = await Promise.allSettled(promises);
  console.log(`Success: ${results.filter(r => r.status === 'fulfilled').length}`);
}
```

### Test Pagination
```typescript
// Test async iteration
async function testPagination() {
  const client = new SlackClient(token, teamId);

  let count = 0;
  for await (const channel of client.getAllChannels()) {
    console.log(`Channel: ${channel.name}`);
    count++;
    if (count >= 10) break; // Stop after 10 for testing
  }
}
```

---

## Conclusion

Migration to `@slack/web-api` SDK will:
1. **Reduce code complexity** by 60%
2. **Eliminate custom rate limiting** code
3. **Provide automatic retries** with exponential backoff
4. **Add full type safety** for all API calls
5. **Simplify pagination** with async iterators

**Total Migration Time**: ~5 hours
**Risk Level**: Low
**Recommendation**: Proceed with migration immediately

---

**Document Status**: Complete
**Next Step**: Begin Phase 1 implementation
**Estimated ROI**: High (reduced maintenance, increased reliability)