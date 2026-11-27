# Petty Crimes 🕵️🎄

A comedy whodunit your family plays on their phones. The host enters the family's names
(plus a fun fact each), picks a scene, theme, difficulty and humour level, and the AI writes a
custom mystery where **the family are the suspects**. Everyone joins with a code, interrogates
the AI-played suspects, collects evidence and makes one accusation. A family leaderboard shows
who cracked it in the fewest questions.

- **Easy**: a petty crime · **Medium**: a bigger crime · **Hard**: a big heist
- **Humour**: Family (all ages) · Cheeky (PG-13) · Grown-ups' table (saucy, nothing explicit)
- Demo case without setup: code `GORBO`

Runs on **Cloudflare Workers** with a **D1** database. Plain HTML/CSS/JS front end in `public/`.

## Deploy (first time)

The D1 database `pettycrimes` already exists in your Cloudflare account with its tables, and its
id is in `wrangler.jsonc`. From the project folder (Command Prompt or PowerShell):

```cmd
git pull
npm install
npx wrangler login
npx wrangler secret put ANTHROPIC_API_KEY
npx wrangler secret put HOST_PIN
npx wrangler deploy
```

- `ANTHROPIC_API_KEY`: paste your `sk-ant-api...` key when asked.
- `HOST_PIN`: any PIN you choose. Only someone with the PIN can create mysteries (which cost money).
- `deploy` prints your URL, like `https://pettycrimes.<your-subdomain>.workers.dev`. Open it on your phone.

After that, `npx wrangler deploy` publishes any update. (Need to recreate the tables? `npm run db:schema`.)

Set a **monthly spend limit** in the Anthropic Console as a safety net.

## What it costs (estimates)

- Writing a mystery (Claude Sonnet 5.5): roughly 5–10 cents.
- Each player's game (Claude Haiku 5.5): roughly 2–3 cents.
- Cloudflare Workers + D1 free tiers easily cover a family Christmas.

Limits built in: questions per player (60/50/40 by difficulty), 40 players per mystery,
host PIN for creating mysteries.

## Develop and test

```cmd
npm test            # engine, generator and API tests (AI is mocked)
npm run typecheck
npx tsx tests/devserver.ts   # UI preview on http://localhost:8788 with a scripted AI, no key needed (PIN 4242)
```

For a full local Worker: create `.dev.vars` with `ANTHROPIC_API_KEY=...` and `HOST_PIN=...`,
run `npm run db:schema:local`, then `npm run dev`.

## How it fits together

| File | Job |
| --- | --- |
| `src/index.ts` | Worker entry and API routes |
| `src/game.ts` | Runs a turn: input check, question budget, prompt, AI, output check, rules, memory |
| `src/generate.ts` | Writes the custom case from the host's setup; **code picks the culprit and sets the rules** |
| `src/caseFile.ts` | Normalises and validates cases (playable and solvable) |
| `src/rules.ts` | Clue unlocks, confession, accusation. The AI never decides outcomes |
| `src/prompts.ts`, `src/style.ts` | Suspect prompts, humour levels, themes, difficulty |
| `src/brain.ts` | Claude via fetch, with prompt caching; offline fallback |
| `src/store.ts` | D1 storage (memory store for tests) |
| `public/` | Phone-first UI |
