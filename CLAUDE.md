# CLAUDE.md — Petty Crimes

A family Christmas comedy whodunit played on phones. The host sets up family members (the
suspects), scene, theme, difficulty and humour; the AI writes a custom case; each family member
joins with a code and interrogates AI-played suspects. See `README.md` and `docs/design.md`.

## Golden rule: the game holds the truth, the AI only acts

- The case file is the single source of truth: culprit, timeline, clues, who knows what.
- **Code picks the culprit** (`generate.ts: prepare`) and sets budget, confession rule and ranks.
  The model only writes the story and characters.
- Generated cases must pass `caseProblems()` (playable and solvable without the culprit's help).
- A suspect's prompt contains ONLY that suspect's facts, secret, lies, tells and clues, plus
  evidence shown to them. Never the culprit id, truth, timeline or other suspects' knowledge.
- The model returns dialogue plus ONE action; `rules.ts` validates and applies it.
- Winning is `accusation === case.culprit`, decided in code.

## Stack

- Cloudflare Worker in TypeScript (`src/`), static assets in `public/`, D1 database `pettycrimes`.
- Anthropic Messages API via `fetch` (no SDK). Suspects: `claude-haiku-5-5`. Case writing: `claude-sonnet-5-5`.
- Secrets: `ANTHROPIC_API_KEY`, `HOST_PIN` (wrangler secrets, never committed).
- Front end: plain HTML/CSS/JS, phone-first (min 16px inputs, 44px+ tap targets, text-size toggle).

## Audience and tone

- Real family, ages 17 to 75. Jokes must land across generations.
- Humour levels: family / cheeky / grownups (saucy innuendo, moderate swearing, no f-words,
  nothing explicit). Never mock age, weight, appearance, health, money or religion.
- Suspects stay in character, never mention being an AI, never invent clues.

## Working agreements

- `npm test` and `npm run typecheck` must pass before saying work is done.
- The AI is mocked in tests (`tests/helpers.ts: FakeBrain`, `fakeFetch`).
- UI changes: check at phone size (`npx tsx tests/devserver.ts`, PIN 4242).
- Keep functions small and typed. Ask before adding dependencies.
