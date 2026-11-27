"""Opt-in live test against the real API: pytest -m live (needs ANTHROPIC_API_KEY)."""

import os

import pytest

from app.brain import AnthropicBrain
from app.game import GameService
from app.store import InMemorySessionStore


@pytest.mark.live
def test_priya_replies_in_character():
    assert os.environ.get("ANTHROPIC_API_KEY"), "set ANTHROPIC_API_KEY"
    game = GameService(brain=AnthropicBrain(), store=InMemorySessionStore())
    s = game.new_session("gorbo")
    r = game.chat(s.id, "priya", "Priya, where's Gorbo? Be honest.")
    assert r.dialogue and len(r.dialogue) < 600
    print("\nPriya:", r.dialogue, "| mood:", r.mood, "| clue:", r.new_clue)
    print(game.debug_usage(s.id))
