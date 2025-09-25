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
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        res.status(401).json({
          ok: false,
          error: 'not_authed'
        });
        return;
      }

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
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        res.status(401).json({
          ok: false,
          error: 'not_authed'
        });
        return;
      }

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

    // Users list
    this.app.post('/api/users.list', (req, res) => {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        res.status(401).json({
          ok: false,
          error: 'not_authed'
        });
        return;
      }

      res.json({
        ok: true,
        members: [
          {
            id: 'U123456',
            name: 'john.doe',
            real_name: 'John Doe',
            is_bot: false
          },
          {
            id: 'U789012',
            name: 'jane.smith',
            real_name: 'Jane Smith',
            is_bot: false
          }
        ]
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
        missing_scope: {
          ok: false,
          error: 'missing_scope',
          needed: 'conversations:read'
        },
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

  setRateLimit(limit: number): void {
    this.rateLimitAfter = limit;
  }
}