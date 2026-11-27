// Normalise and validate case files, whether hand-written or AI-generated.

import type { Case, Clue, Suspect } from "./types";

export class CaseError extends Error {}

type Raw = Record<string, any>;

const str = (v: unknown, fallback = ""): string => (typeof v === "string" ? v : fallback);
const strList = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x) => typeof x === "string") : typeof v === "string" ? [v] : [];

/** Turn loosely-shaped JSON into a Case (fills defaults, coerces lists). Does not validate. */
export function normaliseCase(raw: Raw): Case {
  const suspects: Suspect[] = (raw.suspects ?? []).map((s: Raw) => ({
    id: str(s.id),
    name: str(s.name),
    role: str(s.role),
    personality: str(s.personality),
    catchphrase: str(s.catchphrase),
    knows: strList(s.knows),
    secret: str(s.secret),
    lies: strList(s.lies),
    tells: strList(s.tells),
    will_reveal: Array.isArray(s.will_reveal)
      ? Object.fromEntries(s.will_reveal.map((w: Raw) => [str(w.clue_id), str(w.condition)]))
      : { ...(s.will_reveal ?? {}) },
    deflection: str(s.deflection, "Next question, detective."),
    confession_line: typeof s.confession_line === "string" && s.confession_line ? s.confession_line : null,
  }));
  const clues: Clue[] = (raw.clues ?? []).map((c: Raw) => ({
    id: str(c.id),
    name: str(c.name),
    source: strList(c.source),
    description: str(c.description),
    points_to: str(c.points_to),
    key: Boolean(c.key),
  }));
  return {
    id: str(raw.id),
    title: str(raw.title),
    message_budget: Number(raw.message_budget) || 60,
    intro: str(raw.intro),
    culprit: str(raw.culprit),
    truth: str(raw.truth),
    timeline: (raw.timeline ?? []).map((t: Raw) => ({
      time: str(t.time),
      event: str(t.event),
      witnesses: strList(t.witnesses),
    })),
    suspects,
    clues,
    confession: {
      suspect: str(raw.confession?.suspect, str(raw.culprit)),
      min_cards: Number(raw.confession?.min_cards) || 2,
      requires_any: strList(raw.confession?.requires_any),
    },
    endings: { ...(raw.endings ?? {}) },
    ranks: (raw.ranks ?? []).map((r: Raw) => ({ max_messages: Number(r.max_messages), title: str(r.title) })),
    style: raw.style ?? { humour: "cheeky", theme: "House party", difficulty: "easy" },
  };
}

/** Return a list of problems; empty means the case is playable and solvable. */
export function caseProblems(c: Case): string[] {
  const problems: string[] = [];
  const suspectIds = new Set(c.suspects.map((s) => s.id));
  const clueIds = new Set(c.clues.map((x) => x.id));

  if (!c.title) problems.push("missing title");
  if (!c.intro) problems.push("missing intro");
  if (c.suspects.length < 2) problems.push("needs at least 2 suspects");
  if (suspectIds.size !== c.suspects.length) problems.push("suspect ids must be unique");
  if (clueIds.size !== c.clues.length) problems.push("clue ids must be unique");
  if (!suspectIds.has(c.culprit)) problems.push(`culprit '${c.culprit}' is not a suspect id`);
  if (c.confession.suspect !== c.culprit) problems.push("confession.suspect must be the culprit");

  for (const clue of c.clues) {
    if (!clue.id) problems.push("a clue is missing its id");
    if (!clue.source.length) problems.push(`clue '${clue.id}' has no source`);
    for (const src of clue.source) {
      if (src !== "start" && !suspectIds.has(src)) problems.push(`clue '${clue.id}' has unknown source '${src}'`);
    }
  }
  for (const s of c.suspects) {
    if (!s.name || !s.knows.length) problems.push(`suspect '${s.id}' needs a name and facts`);
    for (const clueId of Object.keys(s.will_reveal)) {
      const clue = c.clues.find((x) => x.id === clueId);
      if (!clue) problems.push(`${s.id}.will_reveal names unknown clue '${clueId}'`);
      else if (!clue.source.includes(s.id)) problems.push(`${s.id} reveals '${clueId}' but is not its source`);
    }
  }
  const culprit = c.suspects.find((s) => s.id === c.culprit);
  if (culprit && !culprit.confession_line) problems.push("the culprit needs a confession_line");

  for (const id of c.confession.requires_any) {
    if (!clueIds.has(id)) problems.push(`confession requires unknown clue '${id}'`);
  }
  // Solvable without the culprit's help: enough key clues come from someone else.
  const reachable = c.clues.filter(
    (x) => c.confession.requires_any.includes(x.id) && x.source.some((src) => src !== c.culprit),
  );
  if (reachable.length < c.confession.min_cards) {
    problems.push(
      `only ${reachable.length} key clues can be found without the culprit; need ${c.confession.min_cards}`,
    );
  }
  // Every revealable clue must be revealable by one of its sources.
  for (const clue of c.clues) {
    if (clue.source.includes("start")) continue;
    const anyone = c.suspects.some((s) => clue.source.includes(s.id) && clue.id in s.will_reveal);
    if (!anyone) problems.push(`no suspect has a will_reveal entry for clue '${clue.id}'`);
  }
  if (!c.endings.win) problems.push("endings.win is missing");
  if (!c.ranks.length) problems.push("needs at least one rank");
  return problems;
}

export function validateCase(c: Case): Case {
  const problems = caseProblems(c);
  if (problems.length) throw new CaseError(problems.join("; "));
  return c;
}

export const suspectOf = (c: Case, id: string): Suspect | undefined => c.suspects.find((s) => s.id === id);
export const clueOf = (c: Case, id: string): Clue | undefined => c.clues.find((x) => x.id === id);
export const startingClues = (c: Case): string[] => c.clues.filter((x) => x.source.includes("start")).map((x) => x.id);
