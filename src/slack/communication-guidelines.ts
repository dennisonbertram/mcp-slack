/**
 * Slack communication style guidelines for AI assistants
 */

export const SLACK_COMMUNICATION_GUIDELINES = `
# Slack Communication Guidelines

When posting messages to Slack, follow these essential guidelines:

## Be Extremely Concise
- Keep messages SHORT and to the point
- Use bullet points instead of paragraphs
- Avoid unnecessary greetings or sign-offs
- Get straight to the information

## Slack Style
- Use emojis sparingly and appropriately
- Thread replies when responding to specific messages
- Use @mentions only when necessary
- Format code with backticks \`code\` or triple backticks

## Message Length
- Aim for 1-2 sentences maximum for simple responses
- Use threads for longer discussions
- Break complex information into multiple short messages

## Examples

BAD: "Hello! I hope you're having a great day. I wanted to let you know that I've completed the task you requested. The deployment was successful and everything is working as expected. Please let me know if you need anything else!"

GOOD: "✅ Deployment complete - all systems operational"

BAD: "I'm looking into the issue you mentioned about the authentication system. It seems like there might be a problem with the token validation. I'll need to investigate further."

GOOD: "Investigating auth issue - looks like token validation. Will update shortly."

## Quick Responses
- "Done" instead of "I have completed the task"
- "On it" instead of "I will start working on this now"
- "Fixed" instead of "The issue has been resolved"
- "Checking..." instead of "Let me look into this for you"

Remember: Slack is for quick, efficient communication. Be helpful but TERSE.
`;

export const applySlackStyle = (message: string): string => {
  // Apply basic terseness rules
  return message
    .replace(/I have completed/gi, 'Done')
    .replace(/I will start working on this/gi, 'On it')
    .replace(/The issue has been resolved/gi, 'Fixed')
    .replace(/Let me look into this/gi, 'Checking')
    .replace(/Please let me know if/gi, 'LMK if')
    .trim();
};