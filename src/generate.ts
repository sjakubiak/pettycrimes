// Write a custom case file from the host's setup, then let code (not the model) set the rules.

import { callClaude, ClaudeError, GEN_MODEL, toolInput, usageFrom, type Fetch } from "./brain";
import { caseProblems, normaliseCase } from "./caseFile";
import { AUDIENCE, DIFFICULTY, HUMOUR_RULES, REAL_PEOPLE, THEMES, ranksFor } from "./style";
import { emptyUsage, addUsage, type Case, type Setup, type Usage } from "./types";

export const MIN_MEMBERS = 3;
export const MAX_MEMBERS = 8;

export function slug(name: string, taken: Set<string>): string {
  const base =
    name
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 20) || "suspect";
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}_${n}`;
  taken.add(id);
  return id;
}

const S = (description: string) => ({ type: "string", description });
const LIST = (description: string) => ({ type: "array", items: { type: "string" }, description });

export const CASE_TOOL = {
  name: "create_case",
  description: "Write the complete case file for the mystery.",
  input_schema: {
    type: "object",
    properties: {
      title: S("Funny case title, e.g. 'The Great Gravy Heist'."),
      intro: S("3-5 sentences the players read first: what happened, when it was noticed, who is here. No spoilers."),
      truth: S("2-3 sentences: what really happened and why. Revealed only at the end."),
      timeline: {
        type: "array",
        description: "6-10 events in time order, including red herrings.",
        items: {
          type: "object",
          properties: { time: S("e.g. 8:15 p.m."), event: S("What happened"), witnesses: LIST("suspect ids who saw it") },
          required: ["time", "event", "witnesses"],
        },
      },
      suspects: {
        type: "array",
        description: "One entry per family member, using exactly the given ids and names.",
        items: {
          type: "object",
          properties: {
            id: S("The given id"),
            name: S("The given name"),
            role: S("Who they are tonight, e.g. 'the self-appointed head chef'"),
            personality: S("How they talk and their running comedy bit, built from the fun fact"),
            catchphrase: S("A short funny catchphrase"),
            knows: LIST("4-6 TRUE facts this person knows about tonight, with times. Include what they saw others do."),
            secret: S("An embarrassing but harmless secret that makes them act suspicious"),
            lies: LIST("1-3 lies they tell to protect their secret (the culprit lies about the crime)"),
            tells: LIST("1-3 habits that leak out when nervous"),
            will_reveal: {
              type: "array",
              description: "The clues THIS suspect can reveal and the condition for revealing each.",
              items: {
                type: "object",
                properties: { clue_id: S("id of a clue whose source includes this suspect"), condition: S("When they let it slip") },
                required: ["clue_id", "condition"],
              },
            },
            deflection: S("An in-character line to dodge a question that crosses a line"),
            confession_line: S("Culprit only: a funny tearful confession. Empty string for everyone else."),
          },
          required: ["id", "name", "role", "personality", "catchphrase", "knows", "secret", "lies", "tells", "will_reveal", "deflection", "confession_line"],
        },
      },
      clues: {
        type: "array",
        description: "Evidence cards. Exactly one has source ['start'] (the player starts with it).",
        items: {
          type: "object",
          properties: {
            id: S("snake_case id"),
            name: S("Short card name, e.g. 'Gravy Footprints'"),
            source: LIST("suspect ids who can reveal it, or ['start']"),
            description: S("One sentence on the card"),
            points_to: S("What it suggests (for the case file)"),
            key: { type: "boolean", description: "true if it points at the culprit" },
          },
          required: ["id", "name", "source", "description", "points_to", "key"],
        },
      },
      ending_win: S("Funny ending when the right person is accused (2-3 sentences)."),
      wrong_accusations: {
        type: "array",
        description: "A funny losing ending for accusing each innocent suspect.",
        items: { type: "object", properties: { suspect_id: S("innocent suspect id"), text: S("2 sentences") }, required: ["suspect_id", "text"] },
      },
      ending_out_of_time: S("Funny ending if the detective runs out of questions."),
    },
    required: ["title", "intro", "truth", "timeline", "suspects", "clues", "ending_win", "wrong_accusations", "ending_out_of_time"],
  },
};

export interface PreparedSetup {
  members: { id: string; name: string; about: string }[];
  culprit: string;
}

export function prepare(setup: Setup, random: () => number = Math.random): PreparedSetup {
  const taken = new Set<string>();
  const members = setup.members.map((m) => ({ id: slug(m.name, taken), name: m.name, about: m.about ?? "" }));
  const culprit = members[Math.floor(random() * members.length)].id;
  return { members, culprit };
}

export function generationPrompt(setup: Setup, prep: PreparedSetup): { system: string; user: string } {
  const d = DIFFICULTY[setup.difficulty];
  const theme = THEMES[setup.theme] ?? setup.theme;
  const system = [
    "You write case files for PETTY CRIMES, a comedy whodunit game a real family plays at Christmas on their phones.",
    "Each player interrogates AI-played suspects, collects evidence cards and makes one accusation.",
    "",
    HUMOUR_RULES[setup.humour],
    "",
    AUDIENCE,
    "",
    REAL_PEOPLE,
    "",
    `THEME: ${theme}`,
    `SCENE from the host: ${setup.scene || "(none given; invent one that fits the theme)"}`,
    `DIFFICULTY: ${d.label}. The crime is ${d.crime}`,
    d.suspectStyle,
    "",
    "STRUCTURE RULES (the game checks these):",
    "- Use exactly the suspect ids and names given. Every family member is a suspect.",
    `- The culprit is the suspect with id '${prep.culprit}'. Do not change this.`,
    "- Everyone acts suspicious: each person has an embarrassing harmless secret.",
    `- Include ${d.redHerrings} red herring(s) that make innocent people look guilty.`,
    `- Make at least ${d.keyClues} KEY clues (key: true) that point at the culprit.`,
    `- At least ${d.minCards} key clues must be revealable by someone OTHER than the culprit.`,
    "- Exactly one clue has source ['start']: something the detective notices at the scene, not decisive.",
    "- Every clue (except the start clue) must appear in will_reveal of at least one of its sources.",
    "- A suspect's knows list must contain the facts behind the clues they can reveal.",
    "- Innocent suspects tell the truth about the crime; they only lie to protect their own secret.",
    "- The culprit lies about where they were and what they did, but has tells.",
    "- Keep every text short and punchy. Make it genuinely funny for teens AND grandparents.",
  ].join("\n");
  const user = JSON.stringify(
    {
      family: prep.members.map((m) => ({ id: m.id, name: m.name, fun_fact: m.about || null })),
      culprit_id: prep.culprit,
    },
    null,
    2,
  );
  return { system, user: `Write the case file for this family:\n${user}` };
}

/** Turn the model's tool output into a playable Case with code-set rules. */
export function assembleCase(raw: any, setup: Setup, prep: PreparedSetup, code: string): Case {
  const d = DIFFICULTY[setup.difficulty];
  const c = normaliseCase({ ...raw, culprit: prep.culprit });
  // Names and ids come from the host, never the model.
  const byId = new Map(c.suspects.map((s) => [s.id, s]));
  c.suspects = prep.members.flatMap((m) => {
    const s = byId.get(m.id);
    return s ? [{ ...s, id: m.id, name: m.name }] : [];
  });
  for (const s of c.suspects) if (s.id !== prep.culprit) s.confession_line = null;
  c.id = code;
  c.message_budget = d.budget;
  c.confession = {
    suspect: prep.culprit,
    min_cards: d.minCards,
    requires_any: c.clues.filter((x) => x.key && !x.source.includes("start")).map((x) => x.id),
  };
  c.endings = {
    win: String(raw.ending_win ?? ""),
    out_of_messages: String(raw.ending_out_of_time ?? ""),
    ...Object.fromEntries(
      (raw.wrong_accusations ?? []).map((w: any) => [`accuse_${w.suspect_id}`, String(w.text ?? "")]),
    ),
  };
  c.ranks = ranksFor(d.budget);
  c.style = { humour: setup.humour, theme: setup.theme, difficulty: setup.difficulty };
  return repairCase(c, prep);
}

/**
 * Fix the small mistakes models make instead of throwing the whole mystery away.
 * Anything still wrong afterwards is reported by caseProblems().
 */
export function repairCase(c: Case, prep: PreparedSetup): Case {
  const suspectIds = new Set(prep.members.map((m) => m.id));

  // Every family member must be a suspect: add a plain one if the model dropped someone.
  for (const m of prep.members) {
    if (!c.suspects.some((s) => s.id === m.id)) {
      c.suspects.push({
        id: m.id,
        name: m.name,
        role: "a guest who swears they saw nothing",
        personality: m.about ? `Known for: ${m.about}. Dramatic and easily offended.` : "Dramatic and easily offended.",
        catchphrase: "I'm just here for the food.",
        knows: ["I was at the party all evening and mostly stayed near the snacks."],
        secret: "ate far more of the Christmas cookies than anyone realises",
        lies: ["claims to have eaten only one cookie"],
        tells: ["brushes crumbs off their sweater"],
        will_reveal: {},
        deflection: "Not touching that one, detective.",
        confession_line: null,
      });
    }
  }
  c.suspects = prep.members.map((m) => c.suspects.find((s) => s.id === m.id)!);
  for (const s of c.suspects) if (!s.knows.length) s.knows = ["I was at the party all evening."];

  // Clue ids unique and present; sources limited to real suspects or "start".
  const taken = new Set<string>();
  c.clues = c.clues.flatMap((clue) => {
    const id = slug(clue.id || clue.name || "clue", taken);
    const source = clue.source.filter((src) => src === "start" || suspectIds.has(src));
    return source.length ? [{ ...clue, id, source, name: clue.name || "Mystery Clue" }] : [];
  });

  // will_reveal only names clues the suspect is a source of.
  for (const s of c.suspects) {
    s.will_reveal = Object.fromEntries(
      Object.entries(s.will_reveal).filter(([id]) => c.clues.some((x) => x.id === id && x.source.includes(s.id))),
    );
  }
  // Every revealable clue needs someone who can reveal it.
  for (const clue of c.clues) {
    if (clue.source.includes("start")) continue;
    if (!c.suspects.some((s) => clue.source.includes(s.id) && clue.id in s.will_reveal)) {
      const holder = c.suspects.find((s) => clue.source.includes(s.id))!;
      holder.will_reveal[clue.id] = "when the detective asks about it directly";
      if (!holder.knows.some((k) => k.includes(clue.name))) holder.knows.push(`${clue.name}: ${clue.description}`);
    }
  }

  const culprit = c.suspects.find((s) => s.id === prep.culprit)!;
  if (!culprit.confession_line) culprit.confession_line = "FINE! It was me! But in my defence... it's Christmas!";
  if (!c.title) c.title = "A Very Petty Christmas Crime";
  if (!c.endings.win) c.endings.win = `Case closed! ${culprit.name} confesses everything over dessert.`;

  // Confession needs key evidence that someone other than the culprit can give.
  c.confession.requires_any = c.clues.filter((x) => x.key && !x.source.includes("start")).map((x) => x.id);
  const reachable = c.clues.filter(
    (x) => c.confession.requires_any.includes(x.id) && x.source.some((src) => src !== prep.culprit),
  ).length;
  if (reachable > 0 && reachable < c.confession.min_cards) c.confession.min_cards = reachable;
  return c;
}

export class GenerationFailed extends Error {}

export async function generateCase(
  apiKey: string,
  setup: Setup,
  code: string,
  opts: { fetchFn?: Fetch; model?: string; fallbackModel?: string; random?: () => number } = {},
): Promise<{ case: Case; usage: Usage }> {
  const prep = prepare(setup, opts.random);
  const { system, user } = generationPrompt(setup, prep);
  const usage = emptyUsage();
  let feedback = "";
  let lastProblems: string[] = [];
  // Try the writing model; if the API rejects it (unknown model, overloaded, etc.), fall back.
  const models = [opts.model ?? GEN_MODEL, ...(opts.fallbackModel ? [opts.fallbackModel] : [])];
  let modelIndex = 0;
  for (let attempt = 0; attempt < 2; attempt++) {
    let body: any;
    try {
      body = await callClaude(
        apiKey,
        {
          model: models[modelIndex],
          max_tokens: 16000,
          system,
          messages: [{ role: "user", content: user + feedback }],
          tools: [CASE_TOOL],
          tool_choice: { type: "tool", name: "create_case" },
        },
        opts.fetchFn,
      );
    } catch (e) {
      const status = e instanceof ClaudeError ? e.status : 0;
      console.error(`case writer error on ${models[modelIndex]}`, status, (e as Error).message);
      if (status === 401 || modelIndex >= models.length - 1) throw e;
      modelIndex++;
      attempt--; // the fallback model gets its own full set of attempts
      continue;
    }
    addUsage(usage, usageFrom(body));
    const raw = body?.stop_reason === "max_tokens" ? null : toolInput(body, "create_case");
    if (body?.stop_reason === "max_tokens") {
      lastProblems = ["the case file was too long and got cut off"];
      feedback = "\n\nYour last answer was too long and got cut off. Keep every field much shorter.";
      continue;
    }
    if (raw) {
      const c = assembleCase(raw, setup, prep, code);
      const problems = caseProblems(c);
      if (c.suspects.length !== prep.members.length) problems.push("every family member must be a suspect");
      if (!problems.length) return { case: c, usage };
      lastProblems = problems;
      console.error("generated case rejected", JSON.stringify(problems));
      feedback = `\n\nA previous attempt had these problems, so avoid them:\n- ${problems.join("\n- ")}`;
    } else {
      feedback = "\n\nUse the create_case tool to answer.";
    }
  }
  throw new GenerationFailed(
    `The mystery writer got tangled in tinsel. Please try again.${
      lastProblems.length ? ` (Details: ${lastProblems.slice(0, 3).join("; ")})` : ""
    }`,
  );
}
