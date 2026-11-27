"""CharacterBrain: the swappable layer that turns prompts into in-character replies."""

from __future__ import annotations

import json
import logging
import os
from dataclasses import dataclass, field
from typing import Protocol

from pydantic import ValidationError

from .models import ModelReply, Turn, Usage

log = logging.getLogger(__name__)

DEFAULT_MODEL = os.environ.get("PETTY_MODEL", "claude-haiku-5-5")

RESPOND_TOOL = {
    "name": "respond",
    "description": "Reply to the player in character and choose exactly one action.",
    "input_schema": {
        "type": "object",
        "properties": {
            "dialogue": {"type": "string", "description": "What you say, 1 to 4 sentences."},
            "action": {
                "type": "object",
                "properties": {
                    "type": {
                        "type": "string",
                        "enum": ["none", "reveal_clue", "mood_change", "refuse", "confess"],
                    },
                    "clue_id": {"type": "string", "description": "Required for reveal_clue."},
                    "mood": {"type": "string", "enum": ["calm", "annoyed", "panicking"]},
                },
                "required": ["type"],
            },
        },
        "required": ["dialogue", "action"],
    },
}


@dataclass
class BrainResult:
    reply: ModelReply | None
    usage: Usage = field(default_factory=Usage)


class CharacterBrain(Protocol):
    def reply(self, system: str, context: str, history: list[Turn], message: str) -> BrainResult:
        """Return the suspect's reply, or BrainResult(reply=None) if it could not parse."""
        ...

    def summarize(self, instructions: str, history: list[Turn]) -> tuple[list[str], Usage]:
        """Condense a conversation into a few bullet facts."""
        ...


def clean_api_key() -> str | None:
    """ANTHROPIC_API_KEY with stray whitespace and quotes removed (common on Windows `set`)."""
    key = os.environ.get("ANTHROPIC_API_KEY", "").strip().strip('"').strip("'").strip()
    return key or None


def _usage_from(response: object) -> Usage:
    u = getattr(response, "usage", None)
    if u is None:
        return Usage(calls=1)
    return Usage(
        input_tokens=getattr(u, "input_tokens", 0) or 0,
        output_tokens=getattr(u, "output_tokens", 0) or 0,
        cache_read_tokens=getattr(u, "cache_read_input_tokens", 0) or 0,
        cache_write_tokens=getattr(u, "cache_creation_input_tokens", 0) or 0,
        calls=1,
    )


def _parse_tool_reply(response: object) -> ModelReply | None:
    for block in getattr(response, "content", []):
        if getattr(block, "type", None) == "tool_use" and getattr(block, "name", None) == "respond":
            try:
                return ModelReply.model_validate(block.input)
            except ValidationError as exc:
                log.warning("bad reply shape: %s", exc)
                return None
    return None


class AnthropicBrain:
    """Claude via the official SDK, with forced tool use and prompt caching."""

    def __init__(self, model: str = DEFAULT_MODEL, client: object | None = None) -> None:
        if client is None:
            import anthropic  # imported lazily so tests run without the SDK

            # The SDK falls back to ANTHROPIC_AUTH_TOKEN (bearer auth) when it is set,
            # which breaks plain API-key auth. Drop it for this process and pass the
            # cleaned key explicitly.
            os.environ.pop("ANTHROPIC_AUTH_TOKEN", None)
            client = anthropic.Anthropic(api_key=clean_api_key())
        self.client = client
        self.model = model

    def reply(self, system: str, context: str, history: list[Turn], message: str) -> BrainResult:
        messages = [t.model_dump() for t in history] + [{"role": "user", "content": message}]
        total = Usage()
        for _attempt in range(2):  # contract: retry once on a bad parse
            response = self.client.messages.create(
                model=self.model,
                max_tokens=300,
                system=[
                    {"type": "text", "text": system, "cache_control": {"type": "ephemeral"}},
                    {"type": "text", "text": context},
                ],
                messages=messages,
                tools=[RESPOND_TOOL],
                tool_choice={"type": "tool", "name": "respond"},
            )
            total.add(_usage_from(response))
            parsed = _parse_tool_reply(response)
            if parsed is not None:
                return BrainResult(parsed, total)
        return BrainResult(None, total)

    def summarize(self, instructions: str, history: list[Turn]) -> tuple[list[str], Usage]:
        transcript = "\n".join(f"{t.role.upper()}: {t.content}" for t in history)
        response = self.client.messages.create(
            model=self.model,
            max_tokens=250,
            system=instructions,
            messages=[{"role": "user", "content": transcript}],
        )
        text = "".join(getattr(b, "text", "") for b in getattr(response, "content", []))
        facts = [line.lstrip("- ").strip() for line in text.splitlines() if line.strip()]
        return facts[:5], _usage_from(response)


class OfflineBrain:
    """No-API-key stand-in so the UI can be developed without spending money.

    It does not understand the player; it just stays vaguely in character.
    """

    def reply(self, system: str, context: str, history: list[Turn], message: str) -> BrainResult:
        name = system.split(",", 1)[0].removeprefix("You are ").strip()
        line = (
            f"[offline mode] {name} squints at you. \"No API key, no alibi. "
            "Set ANTHROPIC_API_KEY and ask me again.\""
        )
        return BrainResult(ModelReply(dialogue=line), Usage(calls=1))

    def summarize(self, instructions: str, history: list[Turn]) -> tuple[list[str], Usage]:
        return [f"The player sent {sum(t.role == 'user' for t in history)} messages."], Usage()


def make_brain() -> CharacterBrain:
    key = clean_api_key()
    if key:
        if not key.startswith("sk-ant-api"):
            log.warning("ANTHROPIC_API_KEY doesn't look like an API key (expected 'sk-ant-api...')")
        if os.environ.get("ANTHROPIC_AUTH_TOKEN"):
            log.warning("ANTHROPIC_AUTH_TOKEN is set on this machine; ignoring it and using ANTHROPIC_API_KEY")
        return AnthropicBrain()
    log.warning("ANTHROPIC_API_KEY not set: using OfflineBrain")
    return OfflineBrain()


def reply_to_json(reply: ModelReply) -> str:
    return json.dumps(reply.model_dump(exclude_none=True))
