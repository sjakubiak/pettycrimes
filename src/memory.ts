// Keep prompts small: summarise every N turns and keep only the last few verbatim.

import type { CharacterBrain } from "./brain";
import { summaryPrompt } from "./prompts";
import { emptyUsage, type Suspect, type SuspectState, type Usage } from "./types";

export const SUMMARY_EVERY = 10; // player turns
export const KEEP_TURNS = 10; // player turns kept verbatim (20 messages)

export async function remember(brain: CharacterBrain, suspect: Suspect, st: SuspectState): Promise<Usage> {
  if (st.turns_since_summary < SUMMARY_EVERY) return emptyUsage();
  const { facts, usage } = await brain.summarize(summaryPrompt(suspect), st.history);
  st.memory = [...st.memory, ...facts].slice(-8);
  st.history = st.history.slice(-KEEP_TURNS * 2);
  st.turns_since_summary = 0;
  return usage;
}
