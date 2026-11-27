# Petty Crimes

A comedy detective game where you interrogate AI-driven suspects to solve petty crimes.
Case #1: *Who Stole Gorbo?*

- Design: `docs/design.md`
- Agent instructions: `CLAUDE.md`
- Case data: `cases/gorbo.json`

## Run it locally

```bash
python -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt
export ANTHROPIC_API_KEY=sk-ant-...  # Windows PowerShell: $env:ANTHROPIC_API_KEY="sk-ant-..."
uvicorn app.main:app --reload
```

On Windows Command Prompt:

```cmd
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements-dev.txt
set ANTHROPIC_API_KEY=sk-ant-api...
uvicorn app.main:app --reload
```

(No quotes around the key with `set`. PowerShell: `.venv\Scripts\Activate.ps1` and
`$env:ANTHROPIC_API_KEY="sk-ant-api..."`.)

Open http://127.0.0.1:8000 and start investigating.

Getting a 401 "Invalid bearer token"? Make sure the key starts with `sk-ant-api` (create
one at platform.claude.com under API Keys) and that you set it in the same window you run
uvicorn from. The server ignores any `ANTHROPIC_AUTH_TOKEN` left on the machine.

Without `ANTHROPIC_API_KEY` the game runs in **offline mode**: everything works except the
suspects only give a placeholder line. Handy for UI work without spending money.

## Settings (environment variables)

| Variable | Default | What it does |
| --- | --- | --- |
| `ANTHROPIC_API_KEY` | — | Your API key. Server-side only. |
| `PETTY_MODEL` | `claude-haiku-5-5` | Model used for suspects. |
| `RATE_LIMIT_PER_MIN` | `20` | Chat messages per IP per minute. |
| `PETTY_DEBUG` | `0` | `1` enables `/api/debug/usage/{session_id}` (tokens + estimated cost). |

Also set a monthly spend limit on your Anthropic account before sharing the game.

## Tests

```bash
pytest              # fast tests, the AI is mocked
pytest -m live -s   # one real API call, prints Priya's reply and the cost
```

## How it fits together

- `app/game.py` runs one turn: input check → message budget → prompt → model → output check → rules → memory.
- `app/prompts.py` gives each suspect only their own slice of the case file.
- `app/rules.py` decides clue unlocks, confessions and the accusation. The model never does.
- `app/brain.py` is the swappable AI layer (`AnthropicBrain`, `OfflineBrain`).
- `web/` is the plain HTML/CSS/JS front end.
