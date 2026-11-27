from __future__ import annotations

import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.brain import BrainResult  # noqa: E402
from app.case_loader import load_case  # noqa: E402
from app.game import GameService  # noqa: E402
from app.models import Action, ModelReply, Turn, Usage  # noqa: E402
from app.store import InMemorySessionStore  # noqa: E402


def pytest_configure(config):
    config.addinivalue_line("markers", "live: calls the real Anthropic API (opt-in)")


def pytest_collection_modifyitems(config, items):
    if config.getoption("-m") and "live" in config.getoption("-m"):
        return
    skip = pytest.mark.skip(reason="live test: run with -m live and ANTHROPIC_API_KEY set")
    for item in items:
        if "live" in item.keywords:
            item.add_marker(skip)


class FakeBrain:
    """Scripted brain. Queue replies; records every prompt it receives."""

    def __init__(self) -> None:
        self.queue: list[ModelReply | None] = []
        self.calls: list[dict] = []
        self.summaries = 0

    def say(self, dialogue: str, **action) -> "FakeBrain":
        self.queue.append(ModelReply(dialogue=dialogue, action=Action(**action)))
        return self

    def reply(self, system: str, context: str, history: list[Turn], message: str) -> BrainResult:
        self.calls.append({"system": system, "context": context, "history": history, "message": message})
        reply = self.queue.pop(0) if self.queue else ModelReply(dialogue="...")
        return BrainResult(reply, Usage(input_tokens=1000, output_tokens=50, calls=1))

    def summarize(self, instructions: str, history: list[Turn]):
        self.summaries += 1
        return ["summary fact"], Usage(input_tokens=500, output_tokens=40, calls=1)


@pytest.fixture
def case():
    return load_case("gorbo")


@pytest.fixture
def brain():
    return FakeBrain()


@pytest.fixture
def game(brain):
    return GameService(brain=brain, store=InMemorySessionStore())
