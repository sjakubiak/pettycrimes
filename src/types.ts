// Core data types shared by the Worker and tests.

export type Mood = "calm" | "annoyed" | "panicking";
export type ActionType = "none" | "reveal_clue" | "mood_change" | "refuse" | "confess";
export type Difficulty = "easy" | "medium" | "hard";
export type Humour = "family" | "cheeky" | "grownups";

export interface TimelineEvent {
  time: string;
  event: string;
  witnesses: string[];
}

export interface Suspect {
  id: string;
  name: string;
  role: string;
  personality: string;
  catchphrase: string;
  knows: string[];
  secret: string;
  lies: string[];
  tells: string[];
  /** clue id -> when this suspect lets it slip */
  will_reveal: Record<string, string>;
  deflection: string;
  confession_line: string | null;
}

export interface Clue {
  id: string;
  name: string;
  /** suspect ids that can reveal it, or "start" for evidence the player begins with */
  source: string[];
  description: string;
  points_to: string;
  key: boolean;
}

export interface Rank {
  max_messages: number;
  title: string;
}

export interface Style {
  humour: Humour;
  theme: string;
  difficulty: Difficulty;
}

export interface Case {
  id: string;
  title: string;
  message_budget: number;
  intro: string;
  culprit: string;
  truth: string;
  timeline: TimelineEvent[];
  suspects: Suspect[];
  clues: Clue[];
  confession: { suspect: string; min_cards: number; requires_any: string[] };
  /** "win", "accuse_<suspect id>", "out_of_messages" */
  endings: Record<string, string>;
  ranks: Rank[];
  style?: Style;
}

export interface Action {
  type: ActionType;
  clue_id?: string | null;
  mood?: Mood | null;
}

export interface ModelReply {
  dialogue: string;
  action: Action;
}

export interface Turn {
  role: "user" | "assistant";
  content: string;
}

export interface SuspectState {
  mood: Mood;
  history: Turn[];
  memory: string[];
  turns_since_summary: number;
  evidence_shown: string[];
  confessed: boolean;
}

export interface Usage {
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens: number;
  cache_write_tokens: number;
  calls: number;
}

export interface SessionState {
  id: string;
  code: string;
  player: string;
  messages_used: number;
  evidence: string[];
  suspects: Record<string, SuspectState>;
  accused: string | null;
  ending: string | null;
  usage: Usage;
}

// ------------------------------------------------------------------ setup

export interface FamilyMember {
  name: string;
  about?: string;
}

export interface Setup {
  members: FamilyMember[];
  scene: string;
  theme: string;
  difficulty: Difficulty;
  humour: Humour;
}

export const emptyUsage = (): Usage => ({
  input_tokens: 0,
  output_tokens: 0,
  cache_read_tokens: 0,
  cache_write_tokens: 0,
  calls: 0,
});

export function addUsage(into: Usage, more: Usage): void {
  into.input_tokens += more.input_tokens;
  into.output_tokens += more.output_tokens;
  into.cache_read_tokens += more.cache_read_tokens;
  into.cache_write_tokens += more.cache_write_tokens;
  into.calls += more.calls;
}
