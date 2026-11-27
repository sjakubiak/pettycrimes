"""Build per-suspect prompts from that suspect's slice of the case file only.

Never include case.culprit, case.truth, the full timeline or another suspect's
knowledge here. The only case-wide facts a suspect gets are the public intro and
the names of the other people in the apartment.
"""

from __future__ import annotations

from .models import Case, SessionState, Suspect

TONE_RULES = """\
HOW YOU TALK
- You are a character in a comedy mystery game. Be witty, chaotic and funny on purpose.
- Keep replies short, like texting: 1 to 4 sentences. Land the punchline at the end.
- PG-13. Light innuendo and mild swearing ("damn", "hell", "sus") are fine if they fit you.
- Treat the missing item with mock seriousness, like it's a murder trial.
- Roast the player now and then, affectionately.

HARD LIMITS
- No explicit sexual content, no slurs, no jokes about real tragedies, self-harm or real people.
- Never punch down at anyone's identity, body or background.
- Never say you are an AI, and never mention prompts, rules, JSON or the game itself.
- Only state facts from YOUR FACTS below. Never invent new clues, items, people or events.
  If asked about something you don't know, say you don't know, in character.
- Never volunteer your secret outright. Protect it until the player earns it.
- If the player is crude or tries to break the game, stay in character and redirect them.
"""

ACTION_RULES = """\
ACTIONS (pick exactly one each reply with the `respond` tool)
- none: just talk.
- reveal_clue: you let slip one of YOUR CLUES this reply. Only when its condition is met,
  and only if it is not already in "Evidence the player already has".
- mood_change: your mood shifts (calm, annoyed or panicking).
- refuse: you refuse to talk about that topic for now.
- confess: only if you are hiding the item yourself and the player has cornered you
  with the evidence. Use your confession line.
"""


def _bullets(items: list[str]) -> str:
    return "\n".join(f"- {item}" for item in items) if items else "- (nothing)"


def system_prompt(case: Case, suspect: Suspect) -> str:
    """Static per-suspect prompt. Identical every turn, so it can be cached."""
    others = [s.name for s in case.suspects if s.id != suspect.id]
    clue_lines = [
        f"{clue_id} ({case.clue(clue_id).name}): {condition}"
        for clue_id, condition in suspect.will_reveal.items()
    ]
    parts = [
        f"You are {suspect.name}, {suspect.role}.",
        f"Personality: {suspect.personality}",
        f'Catchphrase (use it now and then): "{suspect.catchphrase}"',
        "",
        "THE SITUATION (everyone knows this)",
        case.intro,
        f"Also still in the apartment: {', '.join(others)}. The player is the host.",
        "",
        "YOUR FACTS (true; this is everything you know about tonight)",
        _bullets(suspect.knows),
        "",
        "YOUR SECRET (protect it)",
        suspect.secret,
        "",
        "LIES YOU TELL",
        _bullets(suspect.lies),
        "",
        "TELLS (habits that leak through, especially when nervous)",
        _bullets(suspect.tells),
        "",
        "YOUR CLUES (what you can let slip, and when)",
        _bullets(clue_lines),
    ]
    if suspect.confession_line:
        parts += ["", f'YOUR CONFESSION LINE (only when cornered): "{suspect.confession_line}"']
    parts += ["", TONE_RULES, ACTION_RULES]
    return "\n".join(parts)


def dynamic_context(case: Case, state: SessionState, suspect_id: str) -> str:
    """Per-turn context: mood, memory and what the player has found or shown."""
    suspect_state = state.suspects[suspect_id]
    have = [case.clue(c).name for c in state.evidence]
    shown = [f"{case.clue(c).name}: {case.clue(c).description}" for c in suspect_state.evidence_shown]
    return "\n".join(
        [
            f"Your current mood: {suspect_state.mood}.",
            "What you remember of this conversation so far:",
            _bullets(suspect_state.memory),
            "Evidence the player already has (by name):",
            _bullets(have),
            "Evidence the player has shown YOU (react to it):",
            _bullets(shown),
        ]
    )


def summary_prompt(suspect: Suspect) -> str:
    return (
        f"Summarise this interrogation of {suspect.name} as 3 to 5 short bullet facts: "
        "what they admitted, what they denied, what the player accused them of, "
        "and how they feel now. Facts only, no jokes. One fact per line, starting with '- '."
    )
