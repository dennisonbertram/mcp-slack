import { z } from 'zod';
import dotenv from 'dotenv';

dotenv.config();

const ConfigSchema = z.object({
  slack: z.object({
    botToken: z.string().min(1).startsWith('xoxb-'),
    teamId: z.string().regex(/^T[A-Z0-9]+$/),
    channelIds: z.array(z.string().regex(/^[CGDW][A-Z0-9]+$/)).optional()
  })
});

export function createConfig() {
  const channelIdsString = process.env.SLACK_CHANNEL_IDS;
  const channelIds = channelIdsString ?
    channelIdsString.split(',').filter(Boolean).map(id => id.trim()) :
    undefined;

  return ConfigSchema.parse({
    slack: {
      botToken: process.env.SLACK_BOT_TOKEN,
      teamId: process.env.SLACK_TEAM_ID,
      channelIds
    }
  });
}

// Default export for convenience
export const config = createConfig();

export type Config = z.infer<typeof ConfigSchema>;