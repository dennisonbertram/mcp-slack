#!/usr/bin/env node
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequest,
  CallToolRequestSchema,
  ListToolsRequestSchema,
  ListResourcesRequestSchema,
  ReadResourceRequestSchema,
  ListPromptsRequestSchema,
  GetPromptRequestSchema,
  Tool,
  Resource,
  Prompt,
} from "@modelcontextprotocol/sdk/types.js";

import { createConfig } from "./config/index.js";
import { EnhancedSlackClient } from "./slack/enhanced-client.js";
import { AuthValidator } from "./utils/auth.js";
import { MessageSanitizer } from "./utils/sanitizer.js";
import { SLACK_COMMUNICATION_GUIDELINES } from "./slack/communication-guidelines.js";

// Type definitions for tool arguments
interface ListChannelsArgs {
  limit?: number;
  cursor?: string;
}

interface PostMessageArgs {
  channel_id: string;
  text: string;
}

interface ReplyToThreadArgs {
  channel_id: string;
  thread_ts: string;
  text: string;
}

interface AddReactionArgs {
  channel_id: string;
  timestamp: string;
  reaction: string;
}

interface GetChannelHistoryArgs {
  channel_id: string;
  limit?: number;
}

interface GetThreadRepliesArgs {
  channel_id: string;
  thread_ts: string;
}

interface GetUsersArgs {
  cursor?: string;
  limit?: number;
}

interface GetUserProfileArgs {
  user_id: string;
}

// New enhanced tool arguments
interface SearchChannelsArgs {
  query: string;
}

interface LookupUserArgs {
  query: string;
}

interface SearchUsersArgs {
  query: string;
}

interface MessageUserArgs {
  user_query: string;
  text: string;
}

interface GetChannelByReferenceArgs {
  reference: string;
}

interface SearchMessagesArgs {
  query: string;
  channel?: string;
  from_user?: string;
  limit?: number;
}

// Tool definitions
const listChannelsTool: Tool = {
  name: "slack_list_channels",
  description: "List public or pre-defined channels in the workspace with pagination",
  inputSchema: {
    type: "object",
    properties: {
      limit: {
        type: "number",
        description:
          "Maximum number of channels to return (default 100, max 200)",
        default: 100,
      },
      cursor: {
        type: "string",
        description: "Pagination cursor for next page of results",
      },
    },
  },
};

const postMessageTool: Tool = {
  name: "slack_post_message",
  description: "Post a new message to a Slack channel",
  inputSchema: {
    type: "object",
    properties: {
      channel_id: {
        type: "string",
        description: "The ID of the channel to post to",
      },
      text: {
        type: "string",
        description: "The message text to post",
      },
    },
    required: ["channel_id", "text"],
  },
};

const replyToThreadTool: Tool = {
  name: "slack_reply_to_thread",
  description: "Reply to a specific message thread in Slack",
  inputSchema: {
    type: "object",
    properties: {
      channel_id: {
        type: "string",
        description: "The ID of the channel containing the thread",
      },
      thread_ts: {
        type: "string",
        description: "The timestamp of the parent message in the format '1234567890.123456'. Timestamps in the format without the period can be converted by adding the period such that 6 numbers come after it.",
      },
      text: {
        type: "string",
        description: "The reply text",
      },
    },
    required: ["channel_id", "thread_ts", "text"],
  },
};

const addReactionTool: Tool = {
  name: "slack_add_reaction",
  description: "Add a reaction emoji to a message",
  inputSchema: {
    type: "object",
    properties: {
      channel_id: {
        type: "string",
        description: "The ID of the channel containing the message",
      },
      timestamp: {
        type: "string",
        description: "The timestamp of the message to react to",
      },
      reaction: {
        type: "string",
        description: "The name of the emoji reaction (without ::)",
      },
    },
    required: ["channel_id", "timestamp", "reaction"],
  },
};

const getChannelHistoryTool: Tool = {
  name: "slack_get_channel_history",
  description: "Get recent messages from a channel",
  inputSchema: {
    type: "object",
    properties: {
      channel_id: {
        type: "string",
        description: "The ID of the channel",
      },
      limit: {
        type: "number",
        description: "Number of messages to retrieve (default 10)",
        default: 10,
      },
    },
    required: ["channel_id"],
  },
};

const getThreadRepliesTool: Tool = {
  name: "slack_get_thread_replies",
  description: "Get all replies in a message thread",
  inputSchema: {
    type: "object",
    properties: {
      channel_id: {
        type: "string",
        description: "The ID of the channel containing the thread",
      },
      thread_ts: {
        type: "string",
        description: "The timestamp of the parent message in the format '1234567890.123456'. Timestamps in the format without the period can be converted by adding the period such that 6 numbers come after it.",
      },
    },
    required: ["channel_id", "thread_ts"],
  },
};

const getUsersTool: Tool = {
  name: "slack_get_users",
  description:
    "Get a list of all users in the workspace with their basic profile information",
  inputSchema: {
    type: "object",
    properties: {
      cursor: {
        type: "string",
        description: "Pagination cursor for next page of results",
      },
      limit: {
        type: "number",
        description: "Maximum number of users to return (default 100, max 200)",
        default: 100,
      },
    },
  },
};

const getUserProfileTool: Tool = {
  name: "slack_get_user_profile",
  description: "Get detailed profile information for a specific user",
  inputSchema: {
    type: "object",
    properties: {
      user_id: {
        type: "string",
        description: "The ID of the user",
      },
    },
    required: ["user_id"],
  },
};

// New enhanced tools
const searchChannelsTool: Tool = {
  name: "slack_search_channels",
  description: "Search for channels by name, topic, or purpose (fuzzy matching)",
  inputSchema: {
    type: "object",
    properties: {
      query: {
        type: "string",
        description: "Search query for channel name, topic, or purpose",
      },
    },
    required: ["query"],
  },
};

const lookupUserTool: Tool = {
  name: "slack_lookup_user",
  description: "Look up a single user by username, email, display name, or user ID",
  inputSchema: {
    type: "object",
    properties: {
      query: {
        type: "string",
        description: "Username, email, display name, or user ID to search for",
      },
    },
    required: ["query"],
  },
};

const searchUsersTool: Tool = {
  name: "slack_search_users",
  description: "Search for all users matching a query",
  inputSchema: {
    type: "object",
    properties: {
      query: {
        type: "string",
        description: "Search query for username, email, or display name",
      },
    },
    required: ["query"],
  },
};

const messageUserTool: Tool = {
  name: "slack_message_user",
  description: "Send a direct message to a user (by username, email, or user ID)",
  inputSchema: {
    type: "object",
    properties: {
      user_query: {
        type: "string",
        description: "Username, email, or user ID of the recipient",
      },
      text: {
        type: "string",
        description: "Message text to send",
      },
    },
    required: ["user_query", "text"],
  },
};

const getChannelByReferenceTool: Tool = {
  name: "slack_get_channel_by_reference",
  description: "Get channel info from URL, channel ID, or channel name",
  inputSchema: {
    type: "object",
    properties: {
      reference: {
        type: "string",
        description: "Slack URL (e.g., https://workspace.slack.com/archives/C123), channel ID (e.g., C123), or channel name",
      },
    },
    required: ["reference"],
  },
};

const searchMessagesTool: Tool = {
  name: "slack_search_messages",
  description: "Search for messages with automatic token limiting",
  inputSchema: {
    type: "object",
    properties: {
      query: {
        type: "string",
        description: "Search query for message content",
      },
      channel: {
        type: "string",
        description: "Optional channel name or ID to search within",
      },
      from_user: {
        type: "string",
        description: "Optional username or user ID to filter messages from",
      },
      limit: {
        type: "number",
        description: "Maximum number of messages to return (default 10)",
        default: 10,
      },
    },
    required: ["query"],
  },
};

async function main() {
  console.error("Starting Slack MCP Server...");

  try {
    // Load and validate configuration
    const config = createConfig();
    console.error(`✓ Configuration loaded for team: ${config.slack.teamId}`);

    // Initialize enhanced Slack client with official SDK
    const slackClient = new EnhancedSlackClient(config.slack.botToken);
    console.error("✓ Enhanced Slack client initialized with official SDK");

    // Validate token and permissions using capability probes
    await AuthValidator.validateToken(slackClient.client);
    console.error("✓ Token and permissions validated");

    // Initialize MCP server
    const server = new Server(
      {
        name: "Slack MCP Server",
        version: "1.0.0",
      },
      {
        capabilities: {
          tools: {},
          resources: {},
          prompts: {},
        },
      },
    );

    // Register tool handler
    server.setRequestHandler(
      CallToolRequestSchema,
      async (request: CallToolRequest) => {
        console.error("Received CallToolRequest:", request);
        try {
          if (!request.params.arguments) {
            throw new Error("No arguments provided");
          }

          switch (request.params.name) {
            case "slack_list_channels": {
              const args = request.params.arguments as unknown as ListChannelsArgs;
              const response = await slackClient.listChannels(
                args.limit,
                args.cursor,
              );
              return {
                content: [{ type: "text", text: JSON.stringify(response) }],
              };
            }

            case "slack_post_message": {
              const args = request.params.arguments as unknown as PostMessageArgs;
              if (!args.channel_id || !args.text) {
                throw new Error(
                  "Missing required arguments: channel_id and text",
                );
              }

              // Validate channel ID format
              if (!MessageSanitizer.validateChannelId(args.channel_id)) {
                throw new Error(`Invalid channel ID format: ${args.channel_id}`);
              }

              const response = await slackClient.postMessage(
                args.channel_id,
                args.text,
              );
              return {
                content: [{ type: "text", text: JSON.stringify(response) }],
              };
            }

            case "slack_reply_to_thread": {
              const args = request.params.arguments as unknown as ReplyToThreadArgs;
              if (!args.channel_id || !args.thread_ts || !args.text) {
                throw new Error(
                  "Missing required arguments: channel_id, thread_ts, and text",
                );
              }

              // Validate channel ID format
              if (!MessageSanitizer.validateChannelId(args.channel_id)) {
                throw new Error(`Invalid channel ID format: ${args.channel_id}`);
              }

              const response = await slackClient.postMessage(
                args.channel_id,
                args.text,
                args.thread_ts,
              );
              return {
                content: [{ type: "text", text: JSON.stringify(response) }],
              };
            }

            case "slack_add_reaction": {
              const args = request.params.arguments as unknown as AddReactionArgs;
              if (!args.channel_id || !args.timestamp || !args.reaction) {
                throw new Error(
                  "Missing required arguments: channel_id, timestamp, and reaction",
                );
              }

              // Validate channel ID format
              if (!MessageSanitizer.validateChannelId(args.channel_id)) {
                throw new Error(`Invalid channel ID format: ${args.channel_id}`);
              }

              const response = await slackClient.addReaction(
                args.channel_id,
                args.timestamp,
                args.reaction,
              );
              return {
                content: [{ type: "text", text: JSON.stringify(response) }],
              };
            }

            case "slack_get_channel_history": {
              const args = request.params.arguments as unknown as GetChannelHistoryArgs;
              if (!args.channel_id) {
                throw new Error("Missing required argument: channel_id");
              }

              // Validate channel ID format
              if (!MessageSanitizer.validateChannelId(args.channel_id)) {
                throw new Error(`Invalid channel ID format: ${args.channel_id}`);
              }

              // Use safe version with token limiting
              const response = await slackClient.getChannelHistorySafe(
                args.channel_id,
                args.limit,
              );
              return {
                content: [{ type: "text", text: JSON.stringify(response) }],
              };
            }

            case "slack_get_thread_replies": {
              const args = request.params.arguments as unknown as GetThreadRepliesArgs;
              if (!args.channel_id || !args.thread_ts) {
                throw new Error(
                  "Missing required arguments: channel_id and thread_ts",
                );
              }

              // Validate channel ID format
              if (!MessageSanitizer.validateChannelId(args.channel_id)) {
                throw new Error(`Invalid channel ID format: ${args.channel_id}`);
              }

              const response = await slackClient.getThreadReplies(
                args.channel_id,
                args.thread_ts,
              );
              return {
                content: [{ type: "text", text: JSON.stringify(response) }],
              };
            }

            case "slack_get_users": {
              const args = request.params.arguments as unknown as GetUsersArgs;
              const response = await slackClient.getUsers(
                args.limit,
                args.cursor,
              );
              return {
                content: [{ type: "text", text: JSON.stringify(response) }],
              };
            }

            case "slack_get_user_profile": {
              const args = request.params.arguments as unknown as GetUserProfileArgs;
              if (!args.user_id) {
                throw new Error("Missing required argument: user_id");
              }

              // Validate user ID format
              if (!MessageSanitizer.validateUserId(args.user_id)) {
                throw new Error(`Invalid user ID format: ${args.user_id}`);
              }

              const response = await slackClient.getUserProfile(args.user_id);
              return {
                content: [{ type: "text", text: JSON.stringify(response) }],
              };
            }

            // New enhanced tool handlers
            case "slack_search_channels": {
              const args = request.params.arguments as unknown as SearchChannelsArgs;
              if (!args.query) {
                throw new Error("Missing required argument: query");
              }

              const response = await slackClient.searchChannels(args.query);
              return {
                content: [{ type: "text", text: JSON.stringify(response) }],
              };
            }

            case "slack_lookup_user": {
              const args = request.params.arguments as unknown as LookupUserArgs;
              if (!args.query) {
                throw new Error("Missing required argument: query");
              }

              const response = await slackClient.lookupUser(args.query);
              return {
                content: [{ type: "text", text: JSON.stringify(response) }],
              };
            }

            case "slack_search_users": {
              const args = request.params.arguments as unknown as SearchUsersArgs;
              if (!args.query) {
                throw new Error("Missing required argument: query");
              }

              const response = await slackClient.searchUsers(args.query);
              return {
                content: [{ type: "text", text: JSON.stringify(response) }],
              };
            }

            case "slack_message_user": {
              const args = request.params.arguments as unknown as MessageUserArgs;
              if (!args.user_query || !args.text) {
                throw new Error("Missing required arguments: user_query and text");
              }

              const response = await slackClient.messageUser(
                args.user_query,
                args.text
              );
              return {
                content: [{ type: "text", text: JSON.stringify(response) }],
              };
            }

            case "slack_get_channel_by_reference": {
              const args = request.params.arguments as unknown as GetChannelByReferenceArgs;
              if (!args.reference) {
                throw new Error("Missing required argument: reference");
              }

              const response = await slackClient.getChannelByReference(args.reference);
              return {
                content: [{ type: "text", text: JSON.stringify(response) }],
              };
            }

            case "slack_search_messages": {
              const args = request.params.arguments as unknown as SearchMessagesArgs;
              if (!args.query) {
                throw new Error("Missing required argument: query");
              }

              const response = await slackClient.searchMessages(args.query, {
                channel: args.channel,
                from_user: args.from_user,
                limit: args.limit
              });
              return {
                content: [{ type: "text", text: JSON.stringify(response) }],
              };
            }

            default:
              throw new Error(`Unknown tool: ${request.params.name}`);
          }
        } catch (error) {
          console.error("Error executing tool:", error);
          return {
            content: [
              {
                type: "text",
                text: JSON.stringify({
                  error: error instanceof Error ? error.message : String(error),
                }),
              },
            ],
          };
        }
      },
    );

    // Register tools list handler
    server.setRequestHandler(ListToolsRequestSchema, async () => {
      console.error("Received ListToolsRequest");
      return {
        tools: [
          listChannelsTool,
          postMessageTool,
          replyToThreadTool,
          addReactionTool,
          getChannelHistoryTool,
          getThreadRepliesTool,
          getUsersTool,
          getUserProfileTool,
          // Enhanced tools
          searchChannelsTool,
          lookupUserTool,
          searchUsersTool,
          messageUserTool,
          getChannelByReferenceTool,
          searchMessagesTool,
        ],
      };
    });

    // Register resources handler
    server.setRequestHandler(ListResourcesRequestSchema, async () => {
      console.error("Received ListResourcesRequest");
      return {
        resources: [
          {
            uri: "slack://communication-guidelines",
            name: "Slack Communication Guidelines",
            description: "Guidelines for concise, terse Slack messaging style",
            mimeType: "text/plain",
          } as Resource,
        ],
      };
    });

    // Register resource reader
    server.setRequestHandler(ReadResourceRequestSchema, async (request) => {
      console.error("Received ReadResourceRequest:", request);
      if (request.params.uri === "slack://communication-guidelines") {
        return {
          contents: [
            {
              uri: "slack://communication-guidelines",
              mimeType: "text/plain",
              text: SLACK_COMMUNICATION_GUIDELINES,
            },
          ],
        };
      }
      throw new Error(`Unknown resource: ${request.params.uri}`);
    });

    // Register prompts handler
    server.setRequestHandler(ListPromptsRequestSchema, async () => {
      console.error("Received ListPromptsRequest");
      return {
        prompts: [
          {
            name: "slack_message",
            description: "Write a concise Slack message",
            arguments: [
              {
                name: "content",
                description: "The content to convey in the message",
                required: true,
              },
              {
                name: "context",
                description: "Additional context about the conversation",
                required: false,
              },
            ],
          } as Prompt,
          {
            name: "slack_dm",
            description: "Send a direct message to a Slack user",
            arguments: [
              {
                name: "user",
                description: "Username or email of the recipient",
                required: true,
              },
              {
                name: "message",
                description: "The message content",
                required: true,
              },
            ],
          } as Prompt,
        ],
      };
    });

    // Register prompt handler
    server.setRequestHandler(GetPromptRequestSchema, async (request) => {
      console.error("Received GetPromptRequest:", request);

      switch (request.params.name) {
        case "slack_message":
          return {
            description: "Write a concise Slack message",
            messages: [
              {
                role: "system",
                content: {
                  type: "text",
                  text: `${SLACK_COMMUNICATION_GUIDELINES}\n\nWrite an extremely concise Slack message based on the user's input. Be TERSE.`,
                },
              },
              {
                role: "user",
                content: {
                  type: "text",
                  text: `Content: ${request.params.arguments?.content || ""}\nContext: ${request.params.arguments?.context || ""}`,
                },
              },
            ],
          };

        case "slack_dm":
          return {
            description: "Send a direct message to a Slack user",
            messages: [
              {
                role: "system",
                content: {
                  type: "text",
                  text: `${SLACK_COMMUNICATION_GUIDELINES}\n\nCompose a brief DM for Slack. Keep it professional but friendly. Be CONCISE.`,
                },
              },
              {
                role: "user",
                content: {
                  type: "text",
                  text: `To: ${request.params.arguments?.user || ""}\nMessage: ${request.params.arguments?.message || ""}`,
                },
              },
            ],
          };

        default:
          throw new Error(`Unknown prompt: ${request.params.name}`);
      }
    });

    // Start server
    const transport = new StdioServerTransport();
    console.error("Connecting server to transport...");
    await server.connect(transport);

    console.error("✅ Slack MCP Server running on stdio");
  } catch (error) {
    console.error("❌ Failed to start Slack MCP Server:", error);
    process.exit(1);
  }
}

main().catch((error) => {
  console.error("Fatal error in main():", error);
  process.exit(1);
});