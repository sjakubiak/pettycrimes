# Petty Crimes — Design Doc & Case #1: Who Stole Gorbo?

Live version: https://claude.ai/artifact/3xbiZc65kpBgrMA2qujDVc

## Pitch

**Petty Crimes** is a comedy detective game where you solve the pettiest crimes imaginable by interrogating AI-driven suspects who lie, deflect and roast you back. Each case is a short, replayable mystery about something tiny that feels enormous to the victim.

- **Case #1:** *Who Stole Gorbo?* Someone has doll-napped your beloved, extremely ugly plush during a house party.
- **Audience:** teens to late 20s; people who love Among Us-style accusations, TikTok humour and roasting their friends.
- **Tone:** witty, chaotic, a little cheeky (PG-13), never mean-spirited.
- **Platform:** browser first (itch.io), Steam later via a desktop wrapper.
- **Hook:** every suspect is a real AI character, so no two interrogations play the same, but the truth is fixed and fair.

Gorbo is an original character: a lopsided, one-eyed purple plush with three teeth and the face of a disappointed potato. He is not based on any existing toy brand.

## Core loop and rules

You win by accusing the right suspect, and you only get one accusation. Everything else is talking, catching contradictions and collecting evidence.

1. **Read the case intro:** what was taken, when it went missing, who was there.
2. **Interrogate** any suspect in free-text chat, in any order (within the message budget).
3. **Unlock evidence:** when a suspect lets something slip, the game adds an evidence card to your notebook.
4. **Confront:** present an evidence card to a suspect. They must react to it, and lies get harder to keep up.
5. **Accuse:** name the thief. The game checks your answer against the case file, not the AI.

Prototype rules:

- **Message budget:** 60 messages per case; the counter doubles as a score.
- **One accusation.** Right = win screen and rank. Wrong = a funny bad ending, then a retry.
- **Ranks:** Gorbo Whisperer (under 20 messages), Certified Snoop (under 40), Lucky Guess (40+).
- **Session length:** 10 to 20 minutes.

## Architecture

The game holds the truth; the AI only acts. The case file lives on the server, each suspect sees only their slice of it, and code (never the model) decides what evidence unlocks and whether you win.

**Stack:** Python (FastAPI) backend, plain HTML/JS chat front end, Claude Haiku 5.5 for suspects, hosted on Render or Azure. The API key never leaves the server.

**One chat turn:**

1. The player sends a message to a suspect (optionally attaching an evidence card).
2. The backend checks the message budget and rate limit.
3. It builds the prompt: shared tone rules + that suspect's character sheet + only their knowledge slice + evidence shown to them + a memory summary + the last ~10 turns.
4. The model returns structured JSON: `dialogue` plus one `action`.
5. The backend validates and applies the action, and saves state.
6. The front end shows the reply and any new evidence card.

**Allowed actions:**

| Action | Effect | Who checks it |
| --- | --- | --- |
| `none` | Just talk | — |
| `reveal_clue` (clue id) | Adds an evidence card | Game: clue belongs to this suspect and its condition is met |
| `mood_change` (calm / annoyed / panicking) | Changes tone and how easily they crack | Game: clamps to allowed moods |
| `refuse` | Won't discuss that topic yet | — |
| `confess` | Culprit breaks | Game: culprit only, after 2+ key cards were shown |

**Memory:** every ~10 turns, a cheap call summarises each suspect's conversation into 3–5 facts.

**State per session:** case id, messages used, evidence unlocked, evidence shown to each suspect, moods, memory summaries, accusation result.

## Tone, humour and guardrails

The comedy comes from treating a stolen ugly doll with the seriousness of a murder trial, and from suspects who are funny on purpose. PG-13 cheek is welcome; anything explicit, hateful or cruel is not.

**Do:** mock gravity ("Gorbo had his whole life ahead of him"); a running bit, catchphrase and roast style per suspect; short texting-style replies with punchlines at the end; light innuendo and mild swearing where it fits; stay in character and roast weird players.

**Don't:** explicit sexual content, slurs, jokes about real tragedies, self-harm or real people; punching down; breaking character; revealing the solution or inventing clues.

**Guardrails (also needed for Steam's live-AI disclosure):** safety block in every system prompt, input filter, output check with in-character deflections, report button.

## Case #1: Who Stole Gorbo?

**The truth (hidden): Tyler took Gorbo.** After seeing his ex's new-boyfriend Instagram story, he grabbed Gorbo off the balcony and has been crying into him in his room. Gorbo is under Tyler's pillow.

**Player intro:** It's 1:07 a.m. after your housewarming party. Gorbo was on the couch at 9 p.m. Now he's gone. Three people are still in the apartment, and every one of them was seen with Gorbo tonight.

| Time | What happened | Who saw it |
| --- | --- | --- |
| 9:00 p.m. | Party starts; Gorbo on the couch | Everyone |
| 10:30 p.m. | Tyler films a "Gorbo curls" workout reel | Dex, Priya |
| 11:00 p.m. | Priya takes Gorbo to the bathroom for selfies, then returns him | Tyler, Dex |
| 11:30 p.m. | Tyler sees his ex's story and goes quiet | Priya |
| 11:45 p.m. | Dex takes Gorbo to the balcony to impress Mia; leaves him on the balcony chair | Tyler, Priya |
| 12:10 a.m. | Priya posts the 11:00 selfie; it goes viral | — |
| 12:15 a.m. | Tyler takes Gorbo into his room and locks the door | Priya |
| 1:00 a.m. | Dex hears "Goodnight Gorbo, you're the only one who gets me" through Tyler's door | Dex |
| 1:07 a.m. | You notice Gorbo is missing | — |

**Red herrings:** Priya's 12:10 post; Dex was the last person openly seen holding Gorbo.

## Suspects

- **Tyler "Big T" Brennan** (culprit): gym-bro roommate, third person when stressed. Lies that he slept from 11:30. Tells: emotional about Gorbo, knows he "smells like vanilla", talks about his ex, claims his door is "always open". Confesses after any two key cards.
- **Priya Nandakumar:** aspiring influencer, speaks in captions. Secret: the viral post. Reveals the 12:15 balcony sighting once calmed about the post; mentions Tyler's purple-fuzz hoodie when asked about him.
- **Dex Okafor:** DJ who talks like a radio host. Secret: used Gorbo to flirt with Mia and got left on read. Reveals the locked door (asked about 1:00 a.m.) and the "Goodnight Gorbo" whisper (after admitting the balcony story).

## Evidence and endings

| Card | Unlocked from | Points to | Key? |
| --- | --- | --- | --- |
| Gorbo Curls Reel | Start | Tyler online after "bed" | No |
| Viral Post | Dex or Tyler | Priya (red herring) | No |
| Balcony Sighting | Priya | Tyler had Gorbo at 12:15 | Yes |
| Purple Fuzz | Priya | Tyler held Gorbo | Yes |
| Locked Door | Dex | Tyler is hiding something | Yes |
| Goodnight Gorbo | Dex | Tyler has Gorbo now | Yes |

Endings: accuse Tyler = win (Gorbo returned, slightly damp); accuse Priya = she posts "my friend accused me of doll-napping" and gets 2M views; accuse Dex = radio farewell to "the little man"; out of messages = sobbing and "Gorbo" from down the hall at 3 a.m.

## Costs, monetization and roadmap

About 2–3 cents per playthrough on Claude Haiku 5.5 (estimate; measure in the prototype). Guardrails: 60-message budget, per-IP rate limit, monthly spend cap, prompt caching, token logging.

Monetization: Case #1 free on itch.io; full game ~$5; later case packs ($2–3), credits for AI-generated cases, optional bring-your-own-key.

Roadmap:

- [ ] Prototype Case #1 in the browser
- [ ] Playtest with 5–10 friends
- [ ] Polish: portraits, sound, rank screen, share button
- [ ] Publish Case #1 free on itch.io
- [ ] Cases #2–#4 and paid full game
- [ ] Desktop wrapper and Steam page

## Update: family Christmas edition (Nov 27, 2026)

- **Host setup:** 3–8 family members (name + fun fact) become the suspects; scene; theme
  (cozy, North Pole, ski chalet, Victorian manor, cruise); difficulty (easy = petty crime,
  medium = bigger crime, hard = big heist with 3 key cards needed and 40 questions);
  humour (family, cheeky, grown-ups' table). Protected by a host PIN.
- **AI-written cases:** Claude Sonnet writes the case; code picks the culprit, sets the rules
  and rejects unsolvable cases (one retry with feedback).
- **Shared play:** one code/link per mystery, each player plays on their own phone,
  family leaderboard ranks by fewest questions.
- **Audience:** ages 17–75; jokes mix generations; large text and an A+ text-size toggle.
- **Platform:** Cloudflare Worker + D1, replacing the Python prototype.
