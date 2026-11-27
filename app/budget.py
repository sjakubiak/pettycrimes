"""Message budget, per-IP rate limiting and token cost estimates."""

from __future__ import annotations

import time
from collections import defaultdict, deque

from .models import Case, SessionState, Usage

# USD per million tokens for claude-haiku-5-5 (prompts <= 100K tokens).
# Check https://platform.claude.com/docs/en/about-claude/pricing before relying on these.
PRICE_INPUT = 0.10
PRICE_OUTPUT = 0.50
PRICE_CACHE_READ = 0.01
PRICE_CACHE_WRITE = PRICE_INPUT * 1.25


class BudgetExceeded(Exception):
    pass


class RateLimited(Exception):
    pass


def messages_left(case: Case, state: SessionState) -> int:
    return max(case.message_budget - state.messages_used, 0)


def spend_message(case: Case, state: SessionState) -> None:
    if state.messages_used >= case.message_budget:
        raise BudgetExceeded("You're out of questions for this case.")
    state.messages_used += 1


def estimate_cost_usd(usage: Usage) -> float:
    # Anthropic reports input_tokens excluding cached tokens.
    return (
        usage.input_tokens * PRICE_INPUT
        + usage.output_tokens * PRICE_OUTPUT
        + usage.cache_read_tokens * PRICE_CACHE_READ
        + usage.cache_write_tokens * PRICE_CACHE_WRITE
    ) / 1_000_000


class RateLimiter:
    """Sliding window: at most `limit` events per `window` seconds per key."""

    def __init__(self, limit: int = 20, window: float = 60.0, clock=time.monotonic) -> None:
        self.limit = limit
        self.window = window
        self.clock = clock
        self._events: dict[str, deque[float]] = defaultdict(deque)

    def hit(self, key: str) -> None:
        now = self.clock()
        events = self._events[key]
        while events and now - events[0] >= self.window:
            events.popleft()
        if len(events) >= self.limit:
            raise RateLimited("Slow down, detective. Too many questions too fast.")
        events.append(now)
