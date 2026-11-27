"""Keep each suspect's prompt small: summarise every N turns, keep the last few verbatim."""

from __future__ import annotations

from .brain import CharacterBrain
from .models import Suspect, SuspectState, Usage
from .prompts import summary_prompt

SUMMARY_EVERY = 10  # player turns
KEEP_TURNS = 10  # player turns kept verbatim (20 messages)


def remember(brain: CharacterBrain, suspect: Suspect, state: SuspectState) -> Usage:
    """Summarise and trim history once enough turns have passed. Returns usage spent."""
    if state.turns_since_summary < SUMMARY_EVERY:
        return Usage()
    facts, usage = brain.summarize(summary_prompt(suspect), state.history)
    state.memory = (state.memory + facts)[-8:]
    state.history = state.history[-KEEP_TURNS * 2 :]
    state.turns_since_summary = 0
    return usage
