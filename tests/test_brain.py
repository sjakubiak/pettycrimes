"""AnthropicBrain against a fake SDK client: request shape, parsing, retry."""

from types import SimpleNamespace as NS

from app.brain import AnthropicBrain


class FakeMessages:
    def __init__(self, responses):
        self.responses = list(responses)
        self.requests = []

    def create(self, **kwargs):
        self.requests.append(kwargs)
        return self.responses.pop(0)


def tool_response(payload):
    return NS(
        content=[NS(type="tool_use", name="respond", input=payload)],
        usage=NS(input_tokens=120, output_tokens=40, cache_read_input_tokens=900, cache_creation_input_tokens=0),
    )


def make(responses):
    messages = FakeMessages(responses)
    return AnthropicBrain(model="test-model", client=NS(messages=messages)), messages


def test_parses_tool_reply_and_caches_system():
    brain, messages = make([tool_response({"dialogue": "Dex is in the building.", "action": {"type": "none"}})])
    result = brain.reply("SYSTEM", "CONTEXT", [], "hi")
    assert result.reply.dialogue == "Dex is in the building."
    assert result.usage.cache_read_tokens == 900
    req = messages.requests[0]
    assert req["system"][0]["cache_control"] == {"type": "ephemeral"}
    assert req["tool_choice"] == {"type": "tool", "name": "respond"}
    assert req["messages"][-1] == {"role": "user", "content": "hi"}


def test_retries_once_then_gives_up():
    bad = NS(content=[NS(type="text", text="oops")], usage=None)
    brain, messages = make([bad, bad])
    result = brain.reply("S", "C", [], "hi")
    assert result.reply is None and len(messages.requests) == 2


def test_retry_succeeds():
    bad = tool_response({"dialogue": 5})
    good = tool_response({"dialogue": "ok", "action": {"type": "mood_change", "mood": "annoyed"}})
    brain, _ = make([bad, good])
    result = brain.reply("S", "C", [], "hi")
    assert result.reply.action.mood == "annoyed" and result.usage.calls == 2
