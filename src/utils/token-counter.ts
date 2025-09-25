/**
 * Token counting utility for preventing response size overflow
 * Estimates token count based on character length (rough approximation)
 */

export class TokenCounter {
  // Rough estimation: 1 token ≈ 4 characters
  private static readonly CHARS_PER_TOKEN = 4;

  // MCP response token limit
  private static readonly MAX_TOKENS = 25000;

  // Safety buffer to ensure we don't exceed limits
  private static readonly SAFETY_BUFFER = 1000;

  /**
   * Estimate token count from text
   */
  static estimateTokens(text: string): number {
    return Math.ceil(text.length / this.CHARS_PER_TOKEN);
  }

  /**
   * Check if text would exceed token limit
   */
  static wouldExceedLimit(text: string): boolean {
    const tokens = this.estimateTokens(text);
    return tokens > (this.MAX_TOKENS - this.SAFETY_BUFFER);
  }

  /**
   * Get safe limit for number of items based on average item size
   */
  static getSafeItemLimit(
    sampleItem: any,
    maxItems: number = 100
  ): number {
    const sampleText = JSON.stringify(sampleItem);
    const tokensPerItem = this.estimateTokens(sampleText);
    const safeMaxTokens = this.MAX_TOKENS - this.SAFETY_BUFFER;
    const safeItemCount = Math.floor(safeMaxTokens / tokensPerItem);

    return Math.min(safeItemCount, maxItems);
  }

  /**
   * Truncate array to fit within token limit
   */
  static truncateToFit<T>(
    items: T[],
    stringify: (item: T) => string = JSON.stringify
  ): { items: T[], truncated: boolean } {
    let totalTokens = 0;
    const safeItems: T[] = [];
    const maxTokens = this.MAX_TOKENS - this.SAFETY_BUFFER;

    for (const item of items) {
      const itemTokens = this.estimateTokens(stringify(item));
      if (totalTokens + itemTokens > maxTokens) {
        return { items: safeItems, truncated: true };
      }
      safeItems.push(item);
      totalTokens += itemTokens;
    }

    return { items: safeItems, truncated: false };
  }
}