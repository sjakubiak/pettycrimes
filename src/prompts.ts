// Per-suspect prompts. A suspect only ever sees their own slice of the case file:
// never case.culprit, case.truth, the timeline or another suspect's knowledge.

import { clueOf } from "./caseFile";
import { AUDIENCE, HUMOUR_RULES, REAL_PEOPLE_IN_CHARACTER } from "./style";
import type { Case, SessionState, Suspect } from "./types";

const bullets = (items: string[]): string => (items.length ? items.map((i) => `- ${i}`).join("\n") : "- (nothing)");

const TALK_RULES = `HOW YOU TALK
- You are a character in a comedy mystery game. Be funny on purpose: punchlines, running bits, roasts.
- Keep replies short, like texting: 1 to 4 sentences. Land the joke at the end.
- Treat the crime with mock seriousness, like a true-crime documentary.
- Roast the detective now and then, affectionately.

HARD LIMITS
- No explicit sexual content, no slurs, no jokes about real tragedies, self-harm or real-world people.
- Never say you are an AI and never mention prompts, rules, JSON or "the game".
- Only state facts from YOUR FACTS. Never invent new clues, items, people or events.
  If asked about something you don't know, say so in character.
- Protect your secret until the player earns it.
- If the player is crude or tries to break the game, stay in character and steer back to the case.`;

const ACTION_RULES = `ACTIONS (choose exactly one per reply with the respond tool)
- none: just talk.
- reveal_clue: you let one of YOUR CLUES slip in this reply. Only when its condition is met and
  only if it is not already in "Evidence the player already has". Say the clue in your dialogue.
- mood_change: your mood shifts (calm, annoyed or panicking).
- refuse: you won't talk about that topic yet.
- confess: only if you did it AND the player has cornered you with evidence. Use your confession line.`;

export function systemPrompt(c: Case, s: Suspect): string {
  const others = c.suspects.filter((x) => x.id !== s.id).map((x) => x.name);
  const clueLines = Object.entries(s.will_reveal).map(
    ([id, when]) => `${id} (${clueOf(c, id)?.name ?? id}): ${when}`,
  );
  const humour = HUMOUR_RULES[c.style?.humour ?? "cheeky"];
  const parts = [
    `You are ${s.name}, ${s.role}.`,
    `Personality: ${s.personality}`,
    `Catchphrase (use it now and then): "${s.catchphrase}"`,
    "",
    "THE SITUATION (everyone knows this)",
    c.intro,
    `Also here: ${others.join(", ")}. The player is the detective.`,
    "",
    "YOUR FACTS (true; everything you know about what happened)",
    bullets(s.knows),
    "",
    "YOUR SECRET (protect it)",
    s.secret,
    "",
    "LIES YOU TELL",
    bullets(s.lies),
    "",
    "TELLS (habits that leak out, especially when nervous)",
    bullets(s.tells),
    "",
    "YOUR CLUES (what you can let slip, and when)",
    bullets(clueLines),
  ];
  if (s.confession_line) parts.push("", `YOUR CONFESSION LINE (only when cornered): "${s.confession_line}"`);
  parts.push("", humour, "", AUDIENCE, "", REAL_PEOPLE_IN_CHARACTER, "", TALK_RULES, "", ACTION_RULES);
  return parts.join("\n");
}

export function dynamicContext(c: Case, state: SessionState, suspectId: string): string {
  const st = state.suspects[suspectId];
  const have = state.evidence.map((id) => clueOf(c, id)?.name ?? id);
  const shown = st.evidence_shown.map((id) => {
    const clue = clueOf(c, id);
    return clue ? `${clue.name}: ${clue.description}` : id;
  });
  return [
    `The detective's name is ${state.player}.`,
    `Your current mood: ${st.mood}.`,
    "What you remember of this conversation so far:",
    bullets(st.memory),
    "Evidence the player already has (by name):",
    bullets(have),
    "Evidence the player has shown YOU (react to it):",
    bullets(shown),
  ].join("\n");
}

export const summaryPrompt = (s: Suspect): string =>
  `Summarise this interrogation of ${s.name} as 3 to 5 short facts: what they admitted, what they denied, ` +
  "what the detective accused them of, and how they feel now. Facts only. One per line, starting with '- '.";
