// Message budget and cost estimates.

import type { Case, SessionState, Usage } from "./types";

// USD per million tokens. Check https://platform.claude.com/docs/en/about-claude/pricing before relying on these.
export const PRICES: Record<string, { input: number; output: number; cacheRead: number }> = {
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheRead: 0.01 },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheRead: 0.1 },
};

export class BudgetExceeded extends Error {}

export const messagesLeft = (c: Case, s: SessionState): number => Math.max(c.message_budget - s.messages_used, 0);

export function spendMessage(c: Case, s: SessionState): void {
  if (s.messages_used >= c.message_budget) throw new BudgetExceeded("You're out of questions. Time to accuse someone!");
  s.messages_used += 1;
}

export function estimateCostUsd(u: Usage, model = "claude-haiku-5-5"): number {
  const p = PRICES[model] ?? PRICES["claude-haiku-5-5"];
  // Anthropic reports input_tokens excluding cached tokens; cache writes cost 1.25x input.
  return (
    (u.input_tokens * p.input +
      u.output_tokens * p.output +
      u.cache_read_tokens * p.cacheRead +
      u.cache_write_tokens * p.input * 1.25) /
    1_000_000
  );
}
