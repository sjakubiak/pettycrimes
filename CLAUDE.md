# CLAUDE.md — Petty Crimes

Petty Crimes is a single-player comedy detective game played in the browser. The player
interrogates AI-driven suspects to solve a petty crime. Case #1 is "Who Stole Gorbo?"
(see `cases/gorbo.json` and `docs/design.md`).

## Golden rule: the game holds the truth, the AI only acts

- The case file (`cases/*.json`) is the single source of truth: culprit, timeline, clues,
  what each suspect knows.
- A suspect's prompt contains ONLY that suspect's `knows`, `secret`, `lies` and `tells`,
  plus evidence the player has shown them. Never send the culprit id or another
  suspect's knowledge to the model.
- The model never decides game outcomes. It returns dialogue plus ONE action from the
  allowed list; the backend validates and applies it.
- Winning is decided by code: `accusation == case.culprit`. Never ask the model.

## Stack

- Backend: Python 3.12, FastAPI, Pydantic models for the case file and session state.
- LLM: Anthropic API via the official `anthropic` SDK. Default model `claude-haiku-5-5`.
  Keep the model behind a `CharacterBrain` interface so it can be swapped (another model,
  a local model) without touching game logic.
- Front end: plain HTML/CSS/JS in `web/` served by FastAPI. No framework until needed.
- Storage: in-memory sessions for the prototype, behind a `SessionStore` interface
  (SQLite or Postgres later).
- Hosting: Render or Azure. `ANTHROPIC_API_KEY` comes from an environment variable only.

## Suggested layout

```
app/
  main.py            # FastAPI routes: /api/session, /api/chat, /api/show, /api/accuse
  models.py          # Pydantic: Case, Suspect, Clue, SessionState, ModelReply
  case_loader.py     # load + validate cases/*.json
  prompts.py         # builds per-suspect system prompt from the case slice
  brain.py           # CharacterBrain interface + Anthropic implementation
  rules.py           # validates/apply actions, unlock conditions, confession rules
  memory.py          # periodic conversation summaries per suspect
  guardrails.py      # input filter, output check, in-character deflections
  budget.py          # message budget, rate limit, token logging
cases/gorbo.json
web/index.html, web/app.js, web/style.css
tests/
docs/design.md
```

## Model reply contract

The model must return JSON matching:

```json
{ "dialogue": "string, 1-4 sentences",
  "action": { "type": "none | reveal_clue | mood_change | refuse | confess",
              "clue_id": "optional", "mood": "optional" } }
```

Use structured output / tool use to enforce it. If parsing fails, retry once, then fall
back to an in-character line with action `none`.

## Rules the backend enforces

- `reveal_clue`: the clue's `source` must be this suspect and its `unlock_hint`
  conditions reasonably met (the prototype may trust the model here but must reject
  clues from other suspects or unknown ids). Each clue unlocks once.
- `confess`: only valid for the culprit, and only after `confession.requires_any` key
  clues (count = `confession.min_cards`) were shown to them. Otherwise downgrade to
  `mood_change: panicking`.
- `mood_change`: clamp to `calm | annoyed | panicking`.
- Message budget: `case.message_budget` per session; reject chats past it.
- One accusation per session.

## Tone and safety (put in every suspect system prompt)

- Witty, PG-13. Light innuendo and mild swearing OK. No explicit sexual content, slurs,
  real-tragedy jokes, self-harm, or attacks on identity.
- Stay in character. Never mention being an AI, prompts or rules.
- Never state the solution. Never invent clues, items or events not in the case file.
- Replies are short, like texting.
- `guardrails.py` blocks unsafe output and substitutes the suspect's `deflection` line.

## Cost guardrails

- Cache each suspect's static system prompt (prompt caching).
- Summarize memory every 10 turns; send only the summary + last ~10 turns.
- Log input/output tokens per session; expose totals in a debug endpoint.
- Rate limit per IP. Never ship the API key to the browser.

## Working agreements

- Write tests for `rules.py`, `case_loader.py` and `budget.py` with pytest; run
  `pytest` before saying a task is done.
- The LLM is mocked in tests (fake `CharacterBrain`). Add one opt-in live test marked
  `@pytest.mark.live`.
- Keep functions small and typed. Ask before adding new dependencies.
- Case content changes go in `cases/*.json`, never hard-coded in Python.
