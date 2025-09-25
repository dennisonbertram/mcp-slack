#!/usr/bin/env node
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequest,
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";

import { createConfig } from "./config/index.js";
import { SlackClient } from "./slack/client.js";
import { CompositeTools } from "./slack/composite-tools.js";
import { AuthValidator } from "./utils/auth.js";
import { MessageSanitizer } from "./utils/sanitizer.js";
import { enhancedTools } from "./tools/enhanced-descriptions.js";

async function main() {
  console.error("Starting Enhanced Slack MCP Server...");

  try {
    // Load and validate configuration
    const config = createConfig();
    console.error(`✓ Configuration loaded for team: ${config.slack.teamId}`);

    // Initialize Slack client with official SDK
    const slackClient = new SlackClient(config.slack.botToken);
    const compositeTools = new CompositeTools(slackClient.client);
    console.error("✓ Slack client initialized with enhanced features");

    // Validate token and permissions
    await AuthValidator.validateToken(slackClient.client);
    console.error("✓ Token and permissions validated");

    // Initialize MCP server
    const server = new Server(
      {
        name: "Enhanced Slack MCP Server",
        version: "2.0.0",
      },
      {
        capabilities: {
          tools: {},
        },
      },
    );

    // Register tool handler
    server.setRequestHandler(
      CallToolRequestSchema,
      async (request: CallToolRequest) => {
        console.error(`Processing tool: ${request.params.name}`);
        try {
          if (!request.params.arguments) {
            throw new Error("No arguments provided");
          }

          const args = request.params.arguments as any;

          switch (request.params.name) {
            // ===== EXISTING TOOLS WITH ENHANCED OUTPUT =====

            case "slack_list_channels": {
              const response = await slackClient.listChannels(
                args.limit,
                args.cursor,
              );
              return {
                content: [{ type: "text", text: JSON.stringify(response, null, 2) }],
              };
            }

            case "slack_post_message": {
              if (!args.channel_id || !args.text) {
                throw new Error("Missing required arguments: channel_id and text");
              }
              if (!MessageSanitizer.validateChannelId(args.channel_id)) {
                throw new Error(`Invalid channel ID format: ${args.channel_id}`);
              }

              const response = await slackClient.postMessage(
                args.channel_id,
                args.text,
              );
              return {
                content: [{ type: "text", text: JSON.stringify(response, null, 2) }],
              };
            }

            case "slack_reply_to_thread": {
              if (!args.channel_id || !args.thread_ts || !args.text) {
                throw new Error("Missing required arguments: channel_id, thread_ts, and text");
              }
              if (!MessageSanitizer.validateChannelId(args.channel_id)) {
                throw new Error(`Invalid channel ID format: ${args.channel_id}`);
              }

              const response = await slackClient.postMessage(
                args.channel_id,
                args.text,
                args.thread_ts,
              );
              return {
                content: [{ type: "text", text: JSON.stringify(response, null, 2) }],
              };
            }

            case "slack_add_reaction": {
              if (!args.channel_id || !args.timestamp || !args.reaction) {
                throw new Error("Missing required arguments: channel_id, timestamp, and reaction");
              }
              if (!MessageSanitizer.validateChannelId(args.channel_id)) {
                throw new Error(`Invalid channel ID format: ${args.channel_id}`);
              }

              const response = await slackClient.addReaction(
                args.channel_id,
                args.timestamp,
                args.reaction,
              );
              return {
                content: [{ type: "text", text: JSON.stringify(response, null, 2) }],
              };
            }

            case "slack_get_channel_history": {
              if (!args.channel_id) {
                throw new Error("Missing required argument: channel_id");
              }
              if (!MessageSanitizer.validateChannelId(args.channel_id)) {
                throw new Error(`Invalid channel ID format: ${args.channel_id}`);
              }

              const response = await slackClient.getChannelHistory(
                args.channel_id,
                args.limit,
              );
              return {
                content: [{ type: "text", text: JSON.stringify(response, null, 2) }],
              };
            }

            case "slack_get_thread_replies": {
              if (!args.channel_id || !args.thread_ts) {
                throw new Error("Missing required arguments: channel_id and thread_ts");
              }
              if (!MessageSanitizer.validateChannelId(args.channel_id)) {
                throw new Error(`Invalid channel ID format: ${args.channel_id}`);
              }

              const response = await slackClient.getThreadReplies(
                args.channel_id,
                args.thread_ts,
              );
              return {
                content: [{ type: "text", text: JSON.stringify(response, null, 2) }],
              };
            }

            case "slack_get_users": {
              const response = await slackClient.getUsers(
                args.limit,
                args.cursor,
              );
              return {
                content: [{ type: "text", text: JSON.stringify(response, null, 2) }],
              };
            }

            case "slack_get_user_profile": {
              if (!args.user_id) {
                throw new Error("Missing required argument: user_id");
              }
              if (!MessageSanitizer.validateUserId(args.user_id)) {
                throw new Error(`Invalid user ID format: ${args.user_id}`);
              }

              const response = await slackClient.getUserProfile(args.user_id);
              return {
                content: [{ type: "text", text: JSON.stringify(response, null, 2) }],
              };
            }

            // ===== NEW COMPOSITE TOOLS =====

            case "slack_get_conversation_context": {
              if (!args.channel_id || !args.thread_ts) {
                throw new Error("Missing required arguments: channel_id and thread_ts");
              }
              if (!MessageSanitizer.validateChannelId(args.channel_id)) {
                throw new Error(`Invalid channel ID format: ${args.channel_id}`);
              }

              const response = await compositeTools.getConversationContext(
                args.channel_id,
                args.thread_ts,
                args.include_profiles !== false
              );
              return {
                content: [{ type: "text", text: JSON.stringify(response, null, 2) }],
              };
            }

            case "slack_search_messages": {
              if (!args.query) {
                throw new Error("Missing required argument: query");
              }

              const response = await compositeTools.searchMessages(
                args.query,
                args.limit
              );
              return {
                content: [{ type: "text", text: JSON.stringify(response, null, 2) }],
              };
            }

            case "slack_get_channel_info": {
              if (!args.channel_id) {
                throw new Error("Missing required argument: channel_id");
              }
              if (!MessageSanitizer.validateChannelId(args.channel_id)) {
                throw new Error(`Invalid channel ID format: ${args.channel_id}`);
              }

              const response = await compositeTools.getChannelInfo(
                args.channel_id,
                args.include_members === true
              );
              return {
                content: [{ type: "text", text: JSON.stringify(response, null, 2) }],
              };
            }

            case "slack_update_message": {
              if (!args.channel_id || !args.timestamp || !args.text) {
                throw new Error("Missing required arguments: channel_id, timestamp, and text");
              }
              if (!MessageSanitizer.validateChannelId(args.channel_id)) {
                throw new Error(`Invalid channel ID format: ${args.channel_id}`);
              }

              const response = await compositeTools.updateMessage(
                args.channel_id,
                args.timestamp,
                args.text
              );
              return {
                content: [{ type: "text", text: JSON.stringify(response, null, 2) }],
              };
            }

            case "slack_delete_message": {
              if (!args.channel_id || !args.timestamp) {
                throw new Error("Missing required arguments: channel_id and timestamp");
              }
              if (!MessageSanitizer.validateChannelId(args.channel_id)) {
                throw new Error(`Invalid channel ID format: ${args.channel_id}`);
              }

              const response = await compositeTools.deleteMessage(
                args.channel_id,
                args.timestamp
              );
              return {
                content: [{ type: "text", text: JSON.stringify(response, null, 2) }],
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

    // Register tools list handler with enhanced descriptions
    server.setRequestHandler(ListToolsRequestSchema, async () => {
      console.error("Listing enhanced tools");
      return {
        tools: Object.values(enhancedTools),
      };
    });

    // Start server
    const transport = new StdioServerTransport();
    console.error("Connecting enhanced server to transport...");
    await server.connect(transport);

    console.error("✅ Enhanced Slack MCP Server running on stdio");
  } catch (error) {
    console.error("❌ Failed to start Enhanced Slack MCP Server:", error);
    process.exit(1);
  }
}

main().catch((error) => {
  console.error("Fatal error in main():", error);
  process.exit(1);
});