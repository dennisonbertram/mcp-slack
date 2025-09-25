#!/usr/bin/env node
import { Tool } from "@modelcontextprotocol/sdk/types.js";

// Enhanced tool descriptions following MCP best practices
export const enhancedTools: Record<string, Tool> = {
  // ===== EXISTING TOOLS WITH ENHANCED DESCRIPTIONS =====

  slack_list_channels: {
    name: "slack_list_channels",
    description: "List accessible Slack channels in the workspace. Use this to discover channel IDs needed for other operations. Returns both public channels and private channels the bot has access to. Channel IDs start with 'C' for public channels and 'G' for private groups.",
    inputSchema: {
      type: "object",
      properties: {
        limit: {
          type: "number",
          description: "Maximum number of channels to return per page (1-200, default 100). Use smaller values for faster responses.",
          default: 100,
          minimum: 1,
          maximum: 200
        },
        cursor: {
          type: "string",
          description: "Pagination cursor from previous response's next_cursor field. Omit for first page."
        }
      }
    }
  },

  slack_post_message: {
    name: "slack_post_message",
    description: "Post a new message to a Slack channel. Use this for starting new conversations. For replying to existing messages, use slack_reply_to_thread instead. Messages are automatically sanitized to prevent mass mentions (@channel, @here, @everyone).",
    inputSchema: {
      type: "object",
      properties: {
        channel_id: {
          type: "string",
          description: "Channel ID (not name). Format: C[A-Z0-9]+ for public channels, G[A-Z0-9]+ for private channels, D[A-Z0-9]+ for DMs. Get from slack_list_channels.",
          pattern: "^[CGDW][A-Z0-9]+$"
        },
        text: {
          type: "string",
          description: "Message content. Supports basic markdown: *bold*, _italic_, ~strike~, `code`. Links are auto-detected. Max 40,000 characters.",
          maxLength: 40000
        }
      },
      required: ["channel_id", "text"]
    }
  },

  slack_reply_to_thread: {
    name: "slack_reply_to_thread",
    description: "Reply to an existing message thread. Use this to continue conversations. Creates a thread if replying to a non-threaded message. For new messages, use slack_post_message instead.",
    inputSchema: {
      type: "object",
      properties: {
        channel_id: {
          type: "string",
          description: "Channel ID containing the thread. Format: C/G/D/W followed by alphanumeric.",
          pattern: "^[CGDW][A-Z0-9]+$"
        },
        thread_ts: {
          type: "string",
          description: "Timestamp of the parent message. Format: '1234567890.123456' (unix timestamp with microseconds). If you have '1234567890123456', insert a period before the last 6 digits.",
          pattern: "^\\d{10}\\.\\d{6}$"
        },
        text: {
          type: "string",
          description: "Reply content. Supports Slack markdown formatting.",
          maxLength: 40000
        }
      },
      required: ["channel_id", "thread_ts", "text"]
    }
  },

  slack_add_reaction: {
    name: "slack_add_reaction",
    description: "Add an emoji reaction to a message. Use for acknowledging messages or lightweight responses. Common reactions: thumbsup, eyes, white_check_mark, thinking_face, heart.",
    inputSchema: {
      type: "object",
      properties: {
        channel_id: {
          type: "string",
          description: "Channel ID containing the message.",
          pattern: "^[CGDW][A-Z0-9]+$"
        },
        timestamp: {
          type: "string",
          description: "Message timestamp. Format: '1234567890.123456'",
          pattern: "^\\d{10}\\.\\d{6}$"
        },
        reaction: {
          type: "string",
          description: "Emoji name without colons. Examples: 'thumbsup' (not :thumbsup:), 'fire', 'rocket'. Use standard Slack emoji names.",
          pattern: "^[a-z0-9_+-]+$"
        }
      },
      required: ["channel_id", "timestamp", "reaction"]
    }
  },

  slack_get_channel_history: {
    name: "slack_get_channel_history",
    description: "Retrieve recent messages from a channel. Use to understand recent conversation context. Returns messages in reverse chronological order (newest first). For thread replies, use slack_get_thread_replies.",
    inputSchema: {
      type: "object",
      properties: {
        channel_id: {
          type: "string",
          description: "Channel ID to read from. Bot must be a member of the channel.",
          pattern: "^[CGDW][A-Z0-9]+$"
        },
        limit: {
          type: "number",
          description: "Number of messages to retrieve (1-100, default 10). Includes thread parent messages but not replies.",
          default: 10,
          minimum: 1,
          maximum: 100
        }
      },
      required: ["channel_id"]
    }
  },

  slack_get_thread_replies: {
    name: "slack_get_thread_replies",
    description: "Get all replies in a message thread. Use to see full conversation threads. Returns parent message plus all replies in chronological order. For channel messages without threads, use slack_get_channel_history.",
    inputSchema: {
      type: "object",
      properties: {
        channel_id: {
          type: "string",
          description: "Channel ID containing the thread.",
          pattern: "^[CGDW][A-Z0-9]+$"
        },
        thread_ts: {
          type: "string",
          description: "Parent message timestamp. Format: '1234567890.123456'. This is the 'ts' field from any message.",
          pattern: "^\\d{10}\\.\\d{6}$"
        }
      },
      required: ["channel_id", "thread_ts"]
    }
  },

  slack_get_users: {
    name: "slack_get_users",
    description: "List all users in the Slack workspace. Use to discover user IDs for profiles or mentions. Includes active and deactivated users. Results are cached for 5 minutes.",
    inputSchema: {
      type: "object",
      properties: {
        limit: {
          type: "number",
          description: "Maximum users per page (1-200, default 100).",
          default: 100,
          minimum: 1,
          maximum: 200
        },
        cursor: {
          type: "string",
          description: "Pagination cursor from previous response. Omit for first page."
        }
      }
    }
  },

  slack_get_user_profile: {
    name: "slack_get_user_profile",
    description: "Get detailed profile information for a specific user. Use to get email, title, timezone, custom fields. User ID format: U[A-Z0-9]+. Get IDs from slack_get_users or message authors.",
    inputSchema: {
      type: "object",
      properties: {
        user_id: {
          type: "string",
          description: "User ID (not username). Format: U followed by alphanumeric. Example: U01234ABCDE",
          pattern: "^U[A-Z0-9]+$"
        }
      },
      required: ["user_id"]
    }
  },

  // ===== NEW COMPOSITE WORKFLOW TOOLS =====

  slack_get_conversation_context: {
    name: "slack_get_conversation_context",
    description: "Get complete context for a conversation thread in one call. Returns the parent message, all replies, participant profiles, and reactions. Reduces API calls by 60% compared to separate calls. Use when you need to understand a full discussion.",
    inputSchema: {
      type: "object",
      properties: {
        channel_id: {
          type: "string",
          description: "Channel ID containing the conversation.",
          pattern: "^[CGDW][A-Z0-9]+$"
        },
        thread_ts: {
          type: "string",
          description: "Parent message timestamp. Format: '1234567890.123456'",
          pattern: "^\\d{10}\\.\\d{6}$"
        },
        include_profiles: {
          type: "boolean",
          description: "Include full user profiles for all participants (default true).",
          default: true
        }
      },
      required: ["channel_id", "thread_ts"]
    }
  },

  slack_search_messages: {
    name: "slack_search_messages",
    description: "Search for messages across accessible channels. Use to find specific content, mentions, or messages from users. Searches message text and usernames. Results include channel context.",
    inputSchema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Search query. Supports: 'from:@username', 'in:#channel', 'has:reaction', quotes for exact match. Examples: 'deployment issue', 'from:@john budget', '\"exact phrase\"'",
          minLength: 2,
          maxLength: 200
        },
        limit: {
          type: "number",
          description: "Maximum results to return (1-20, default 10).",
          default: 10,
          minimum: 1,
          maximum: 20
        }
      },
      required: ["query"]
    }
  },

  slack_get_channel_info: {
    name: "slack_get_channel_info",
    description: "Get detailed channel metadata including purpose, topic, member count, and recent activity. Use to understand channel context before posting. More efficient than multiple separate calls.",
    inputSchema: {
      type: "object",
      properties: {
        channel_id: {
          type: "string",
          description: "Channel ID to get info for.",
          pattern: "^[CGDW][A-Z0-9]+$"
        },
        include_members: {
          type: "boolean",
          description: "Include list of channel members (default false, can be large).",
          default: false
        }
      },
      required: ["channel_id"]
    }
  },

  slack_update_message: {
    name: "slack_update_message",
    description: "Edit an existing message you posted. Use to correct typos, update information, or add clarification. Can only edit bot's own messages. Preserves reactions and thread replies.",
    inputSchema: {
      type: "object",
      properties: {
        channel_id: {
          type: "string",
          description: "Channel containing the message.",
          pattern: "^[CGDW][A-Z0-9]+$"
        },
        timestamp: {
          type: "string",
          description: "Message timestamp to update.",
          pattern: "^\\d{10}\\.\\d{6}$"
        },
        text: {
          type: "string",
          description: "New message content. Replaces entire message text.",
          maxLength: 40000
        }
      },
      required: ["channel_id", "timestamp", "text"]
    }
  },

  slack_delete_message: {
    name: "slack_delete_message",
    description: "Delete a message posted by the bot. Use to remove incorrect or sensitive information. Can only delete bot's own messages. Cannot be undone.",
    inputSchema: {
      type: "object",
      properties: {
        channel_id: {
          type: "string",
          description: "Channel containing the message.",
          pattern: "^[CGDW][A-Z0-9]+$"
        },
        timestamp: {
          type: "string",
          description: "Message timestamp to delete.",
          pattern: "^\\d{10}\\.\\d{6}$"
        }
      },
      required: ["channel_id", "timestamp"]
    }
  }
};