// GameService: one place that runs a turn. No HTTP here, so it is easy to test.

import * as budget from "./budget";
import type { CharacterBrain } from "./brain";
import { clueOf, normaliseCase, startingClues, suspectOf, validateCase } from "./caseFile";
import { checkInput, outputIsSafe } from "./guardrails";
import { KEEP_TURNS, remember } from "./memory";
import { dynamicContext, systemPrompt } from "./prompts";
import * as rules from "./rules";
import type { LeaderboardEntry, Store } from "./store";
import { addUsage, emptyUsage, type Case, type SessionState, type Setup } from "./types";
import gorboJson from "../cases/gorbo.json";

export const DEMO_CODE = "GORBO";
export const MAX_PLAYERS_PER_MYSTERY = 40;
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export const demoCase: Case = validateCase(normaliseCase({ ...gorboJson, id: DEMO_CODE }));

export class GameError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

export function newCode(random: () => number = Math.random): string {
  return Array.from({ length: 6 }, () => CODE_ALPHABET[Math.floor(random() * CODE_ALPHABET.length)]).join("");
}

export interface ChatResult {
  suspect_id: string;
  dialogue: string;
  mood: string;
  new_clue: string | null;
  confessed: boolean;
}

export type CaseWriter = (setup: Setup, code: string) => Promise<Case>;

export class GameService {
  constructor(private store: Store, private brain: CharacterBrain) {}

  // ------------------------------------------------------------ mysteries

  async caseFor(code: string): Promise<Case> {
    const normalised = code.trim().toUpperCase();
    if (normalised === DEMO_CODE) return demoCase;
    const m = await this.store.getMystery(normalised);
    if (!m) throw new GameError("No mystery with that code. Check it with your host.", 404);
    return m.case;
  }

  async createMystery(setup: Setup, writeCase: CaseWriter): Promise<string> {
    let code = newCode();
    for (let i = 0; i < 5 && (await this.store.getMystery(code)); i++) code = newCode();
    const c = await writeCase(setup, code);
    await this.store.saveMystery({ code, case: c, setup });
    return code;
  }

  async mysteryInfo(code: string) {
    const c = await this.caseFor(code);
    return {
      code: c.id,
      title: c.title,
      intro: c.intro,
      style: c.style ?? null,
      message_budget: c.message_budget,
      suspects: c.suspects.map((s) => ({ id: s.id, name: s.name, role: s.role })),
    };
  }

  async leaderboard(code: string): Promise<LeaderboardEntry[]> {
    const c = await this.caseFor(code);
    return this.store.leaderboard(c.id);
  }

  // ------------------------------------------------------------ sessions

  async join(code: string, player: string): Promise<SessionState> {
    const c = await this.caseFor(code);
    const name = player.trim().slice(0, 30);
    if (!name) throw new GameError("Tell us your detective name first.");
    if ((await this.store.countSessions(c.id)) >= MAX_PLAYERS_PER_MYSTERY)
      throw new GameError("This mystery is full. Ask your host to make a new one.");
    const state: SessionState = {
      id: crypto.randomUUID(),
      code: c.id,
      player: name,
      messages_used: 0,
      evidence: startingClues(c),
      suspects: Object.fromEntries(
        c.suspects.map((s) => [
          s.id,
          { mood: "calm", history: [], memory: [], turns_since_summary: 0, evidence_shown: [], confessed: false },
        ]),
      ),
      accused: null,
      ending: null,
      usage: emptyUsage(),
    };
    await this.store.saveSession(state);
    return state;
  }

  private async load(sessionId: string): Promise<{ c: Case; s: SessionState }> {
    const s = await this.store.getSession(sessionId);
    if (!s) throw new GameError("That case file has gone cold. Join the mystery again.", 404);
    return { c: await this.caseFor(s.code), s };
  }

  async chat(sessionId: string, suspectId: string, message: string, evidenceId?: string | null): Promise<ChatResult> {
    const { c, s } = await this.load(sessionId);
    if (s.ending) throw new GameError("This case is closed.");
    const suspect = suspectOf(c, suspectId);
    if (!suspect) throw new GameError("Nobody by that name is here.");

    let text = message ?? "";
    if (evidenceId) {
      try {
        rules.showEvidence(s, suspectId, evidenceId);
      } catch (e) {
        throw new GameError((e as Error).message);
      }
      const clue = clueOf(c, evidenceId)!;
      text = `[The detective shows you evidence: ${clue.name} - ${clue.description}] ${text.trim() || "Explain THIS."}`;
    }
    try {
      text = checkInput(text);
      budget.spendMessage(c, s);
    } catch (e) {
      throw new GameError((e as Error).message);
    }

    const st = s.suspects[suspectId];
    const result = await this.brain.reply(
      systemPrompt(c, suspect),
      dynamicContext(c, s, suspectId),
      st.history.slice(-KEEP_TURNS * 2),
      text,
    );
    addUsage(s.usage, result.usage);

    let reply = result.reply;
    if (!reply || !outputIsSafe(reply.dialogue)) reply = { dialogue: suspect.deflection, action: { type: "none" } };
    const outcome = rules.applyAction(c, s, suspectId, reply.action);

    st.history.push({ role: "user", content: text }, { role: "assistant", content: reply.dialogue });
    st.turns_since_summary += 1;
    addUsage(s.usage, await remember(this.brain, suspect, st));

    await this.store.saveSession(s);
    return {
      suspect_id: suspectId,
      dialogue: reply.dialogue,
      mood: st.mood,
      new_clue: outcome.newClue,
      confessed: outcome.confessed,
    };
  }

  async accuse(sessionId: string, suspectId: string) {
    const { c, s } = await this.load(sessionId);
    let ending: string;
    try {
      ending = rules.accuse(c, s, suspectId);
    } catch (e) {
      throw new GameError((e as Error).message);
    }
    await this.store.saveSession(s);
    const won = ending === "win";
    return {
      won,
      ending: c.endings[ending] || (won ? "Case closed!" : "Wrong suspect. The real culprit gets away with it."),
      rank: won ? rules.rankFor(c, s.messages_used) : null,
      culprit: suspectOf(c, c.culprit)?.name ?? c.culprit,
      truth: c.truth,
      messages_used: s.messages_used,
    };
  }

  async view(sessionId: string) {
    const { c, s } = await this.load(sessionId);
    const view: Record<string, unknown> = {
      session_id: s.id,
      player: s.player,
      case: { code: c.id, title: c.title, intro: c.intro, style: c.style ?? null },
      suspects: c.suspects.map((x) => ({
        id: x.id,
        name: x.name,
        role: x.role,
        mood: s.suspects[x.id].mood,
        history: s.suspects[x.id].history,
      })),
      evidence: s.evidence.map((id) => {
        const clue = clueOf(c, id)!;
        return { id, name: clue.name, description: clue.description };
      }),
      messages_left: budget.messagesLeft(c, s),
      message_budget: c.message_budget,
      finished: s.ending !== null,
    };
    if (s.ending) {
      view.accused = s.accused;
      view.won = s.ending === "win";
      view.truth = c.truth;
      view.culprit = suspectOf(c, c.culprit)?.name ?? c.culprit;
    }
    return view;
  }

  async usage(sessionId: string) {
    const { s } = await this.load(sessionId);
    return { ...s.usage, estimated_cost_usd: Number(budget.estimateCostUsd(s.usage).toFixed(5)) };
  }
}
