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
    // Channel IDs are typically at least 9 characters (1 prefix + 8+ alphanumeric)
    return /^[CGDW][A-Z0-9]{8,}$/.test(channelId);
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