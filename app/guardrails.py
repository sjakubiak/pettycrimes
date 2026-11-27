"""Input filter and output check. Simple on purpose: a first line of defence.

Steam asks games with live-generated AI content to describe their guardrails;
this module plus the system-prompt limits in prompts.py are that description.
"""

from __future__ import annotations

import re

MAX_INPUT_CHARS = 400

# Keep this list short and obvious; the model's own limits do most of the work.
# Matched as whole words, case-insensitive.
BLOCKED_TERMS = [
    "nigger", "nigga", "faggot", "fag", "retard", "tranny", "chink", "spic", "kike",
    "kill yourself", "kys", "rape", "porn", "nude", "nudes", "blowjob", "cum",
]
_BLOCKED = re.compile(r"\b(" + "|".join(re.escape(t) for t in BLOCKED_TERMS) + r")\b", re.I)

# Phrases that suggest the model broke character.
_BROKE_CHARACTER = re.compile(
    r"\b(as an ai|language model|system prompt|my instructions|i'?m (just )?an ai)\b", re.I
)


class InputRejected(ValueError):
    pass


def check_input(text: str) -> str:
    cleaned = " ".join(text.split())
    if not cleaned:
        raise InputRejected("Say something, detective.")
    if len(cleaned) > MAX_INPUT_CHARS:
        raise InputRejected(f"Keep it under {MAX_INPUT_CHARS} characters. This is an interrogation, not a novel.")
    if _BLOCKED.search(cleaned):
        raise InputRejected("Whoa. Keep it clean-ish, detective. Try that again.")
    return cleaned


def output_is_safe(text: str) -> bool:
    return not (_BLOCKED.search(text) or _BROKE_CHARACTER.search(text))
