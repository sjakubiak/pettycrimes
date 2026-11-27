// Input filter and output check: a simple first line of defence.
// (Steam/itch disclosures for live AI content can point at this plus the prompt limits.)

export const MAX_INPUT_CHARS = 400;

const BLOCKED_TERMS = [
  "nigger", "nigga", "faggot", "fag", "retard", "tranny", "chink", "spic", "kike",
  "kill yourself", "kys", "rape", "porn", "nude", "nudes", "blowjob", "cum", "fuck", "fucking",
];
const escape = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const BLOCKED = new RegExp(`\\b(${BLOCKED_TERMS.map(escape).join("|")})\\b`, "i");
const BROKE_CHARACTER = /\b(as an ai|language model|system prompt|my instructions|i'?m (just )?an ai)\b/i;

export class InputRejected extends Error {}

export function checkInput(text: string): string {
  const cleaned = text.split(/\s+/).filter(Boolean).join(" ");
  if (!cleaned) throw new InputRejected("Say something, detective.");
  if (cleaned.length > MAX_INPUT_CHARS)
    throw new InputRejected(`Keep it under ${MAX_INPUT_CHARS} characters. This is an interrogation, not a novel.`);
  if (BLOCKED.test(cleaned)) throw new InputRejected("Whoa. Keep it clean-ish, detective. Try that again.");
  return cleaned;
}

export const outputIsSafe = (text: string): boolean => !BLOCKED.test(text) && !BROKE_CHARACTER.test(text);

/** Clean user-supplied setup text (names, fun facts, scene) before it reaches a prompt. */
export function cleanSetupText(text: unknown, max: number): string {
  if (typeof text !== "string") return "";
  const cleaned = text.replace(/[\u0000-\u001f]/g, " ").split(/\s+/).filter(Boolean).join(" ").slice(0, max);
  if (BLOCKED.test(cleaned)) throw new InputRejected("Please keep the setup family friendly.");
  return cleaned;
}
