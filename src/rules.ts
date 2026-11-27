// Game rules. The backend, never the model, decides what actually happens.

import { clueOf, suspectOf } from "./caseFile";
import type { Action, Case, Mood, SessionState } from "./types";

const MOODS: Mood[] = ["calm", "annoyed", "panicking"];

export interface Outcome {
  action: Action;
  newClue: string | null;
  confessed: boolean;
  rejected: string | null;
}

const outcome = (action: Action, extra: Partial<Outcome> = {}): Outcome => ({
  action,
  newClue: null,
  confessed: false,
  rejected: null,
  ...extra,
});

export function keyCardsShown(c: Case, s: SessionState, suspectId: string): number {
  const shown = new Set(s.suspects[suspectId].evidence_shown);
  return c.confession.requires_any.filter((id) => shown.has(id)).length;
}

export function canConfess(c: Case, s: SessionState, suspectId: string): boolean {
  return suspectId === c.confession.suspect && keyCardsShown(c, s, suspectId) >= c.confession.min_cards;
}

export function applyAction(c: Case, s: SessionState, suspectId: string, action: Action): Outcome {
  const st = s.suspects[suspectId];
  switch (action.type) {
    case "reveal_clue": {
      const clue = clueOf(c, action.clue_id ?? "");
      if (!clue) return outcome({ type: "none" }, { rejected: `unknown clue '${action.clue_id}'` });
      if (!clue.source.includes(suspectId))
        return outcome({ type: "none" }, { rejected: `${suspectId} is not a source of '${clue.id}'` });
      if (s.evidence.includes(clue.id)) return outcome({ type: "none" }, { rejected: `'${clue.id}' already unlocked` });
      s.evidence.push(clue.id);
      return outcome(action, { newClue: clue.id });
    }
    case "mood_change": {
      const mood: Mood = action.mood && MOODS.includes(action.mood) ? action.mood : "annoyed";
      st.mood = mood;
      return outcome({ type: "mood_change", mood });
    }
    case "confess": {
      if (canConfess(c, s, suspectId)) {
        st.confessed = true;
        st.mood = "panicking";
        return outcome(action, { confessed: true });
      }
      if (suspectId === c.confession.suspect) {
        st.mood = "panicking";
        return outcome({ type: "mood_change", mood: "panicking" }, { rejected: "needs more key evidence" });
      }
      return outcome({ type: "none" }, { rejected: `${suspectId} is not the culprit` });
    }
    case "refuse":
      return outcome(action);
    default:
      return outcome({ type: "none" });
  }
}

export function showEvidence(s: SessionState, suspectId: string, clueId: string): void {
  if (!s.evidence.includes(clueId)) throw new Error("You don't have that evidence yet.");
  const shown = s.suspects[suspectId].evidence_shown;
  if (!shown.includes(clueId)) shown.push(clueId);
}

export function rankFor(c: Case, messagesUsed: number): string {
  const ranks = [...c.ranks].sort((a, b) => a.max_messages - b.max_messages);
  return (ranks.find((r) => messagesUsed <= r.max_messages) ?? ranks[ranks.length - 1]).title;
}

/** Resolve the one accusation; returns the ending key. */
export function accuse(c: Case, s: SessionState, suspectId: string): string {
  if (s.accused !== null) throw new Error("You already made your accusation.");
  if (!suspectOf(c, suspectId)) throw new Error("Nobody by that name is here.");
  s.accused = suspectId;
  s.ending = suspectId === c.culprit ? "win" : `accuse_${suspectId}`;
  return s.ending;
}
