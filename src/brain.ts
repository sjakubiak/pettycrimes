// CharacterBrain: the swappable AI layer. AnthropicBrain talks to the Messages API with fetch
// (no SDK needed on Workers). OfflineBrain lets the UI run without an API key.

import { emptyUsage, type ModelReply, type Turn, type Usage } from "./types";

export const API_URL = "https://api.anthropic.com/v1/messages";
export const CHAT_MODEL = "claude-haiku-5-5";
export const GEN_MODEL = "claude-sonnet-5-5";

export interface BrainResult {
  reply: ModelReply | null;
  usage: Usage;
}

export interface CharacterBrain {
  reply(system: string, context: string, history: Turn[], message: string): Promise<BrainResult>;
  summarize(instructions: string, history: Turn[]): Promise<{ facts: string[]; usage: Usage }>;
}

export const RESPOND_TOOL = {
  name: "respond",
  description: "Reply to the player in character and choose exactly one action.",
  input_schema: {
    type: "object",
    properties: {
      dialogue: { type: "string", description: "What you say, 1 to 4 sentences." },
      action: {
        type: "object",
        properties: {
          type: { type: "string", enum: ["none", "reveal_clue", "mood_change", "refuse", "confess"] },
          clue_id: { type: "string", description: "Required for reveal_clue." },
          mood: { type: "string", enum: ["calm", "annoyed", "panicking"] },
        },
        required: ["type"],
      },
    },
    required: ["dialogue", "action"],
  },
};

export type Fetch = (url: string, init: RequestInit) => Promise<Response>;

export interface ClaudeRequest {
  model: string;
  max_tokens: number;
  system: string | { type: "text"; text: string; cache_control?: { type: "ephemeral" } }[];
  messages: { role: "user" | "assistant"; content: string }[];
  tools?: unknown[];
  tool_choice?: unknown;
}

export class ClaudeError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export function usageFrom(body: any): Usage {
  const u = body?.usage ?? {};
  return {
    input_tokens: u.input_tokens ?? 0,
    output_tokens: u.output_tokens ?? 0,
    cache_read_tokens: u.cache_read_input_tokens ?? 0,
    cache_write_tokens: u.cache_creation_input_tokens ?? 0,
    calls: 1,
  };
}

export async function callClaude(apiKey: string, req: ClaudeRequest, fetchFn: Fetch = fetch): Promise<any> {
  const res = await fetchFn(API_URL, {
    method: "POST",
    headers: {
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    },
    body: JSON.stringify(req),
  });
  const body: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new ClaudeError(res.status, body?.error?.message ?? `Anthropic API error ${res.status}`);
  return body;
}

/** The input of the first tool_use block with this name, or null. */
export function toolInput(body: any, name: string): any {
  for (const block of body?.content ?? []) {
    if (block?.type === "tool_use" && block?.name === name) return block.input;
  }
  return null;
}

export function parseReply(input: any): ModelReply | null {
  if (!input || typeof input.dialogue !== "string" || !input.dialogue.trim()) return null;
  const a = input.action ?? {};
  const types = ["none", "reveal_clue", "mood_change", "refuse", "confess"];
  return {
    dialogue: input.dialogue.trim(),
    action: {
      type: types.includes(a.type) ? a.type : "none",
      clue_id: typeof a.clue_id === "string" ? a.clue_id : null,
      mood: ["calm", "annoyed", "panicking"].includes(a.mood) ? a.mood : null,
    },
  };
}

export class AnthropicBrain implements CharacterBrain {
  constructor(private apiKey: string, private model = CHAT_MODEL, private fetchFn: Fetch = fetch) {}

  async reply(system: string, context: string, history: Turn[], message: string): Promise<BrainResult> {
    const usage = emptyUsage();
    for (let attempt = 0; attempt < 2; attempt++) {
      // contract: retry once on a bad parse
      const body = await callClaude(
        this.apiKey,
        {
          model: this.model,
          max_tokens: 300,
          system: [
            { type: "text", text: system, cache_control: { type: "ephemeral" } },
            { type: "text", text: context },
          ],
          messages: [...history, { role: "user", content: message }],
          tools: [RESPOND_TOOL],
          tool_choice: { type: "tool", name: "respond" },
        },
        this.fetchFn,
      );
      const u = usageFrom(body);
      usage.input_tokens += u.input_tokens;
      usage.output_tokens += u.output_tokens;
      usage.cache_read_tokens += u.cache_read_tokens;
      usage.cache_write_tokens += u.cache_write_tokens;
      usage.calls += 1;
      const reply = parseReply(toolInput(body, "respond"));
      if (reply) return { reply, usage };
    }
    return { reply: null, usage };
  }

  async summarize(instructions: string, history: Turn[]): Promise<{ facts: string[]; usage: Usage }> {
    const transcript = history.map((t) => `${t.role.toUpperCase()}: ${t.content}`).join("\n");
    const body = await callClaude(
      this.apiKey,
      { model: this.model, max_tokens: 250, system: instructions, messages: [{ role: "user", content: transcript }] },
      this.fetchFn,
    );
    const text = (body.content ?? []).map((b: any) => b.text ?? "").join("");
    const facts = text
      .split("\n")
      .map((l: string) => l.replace(/^\s*-\s*/, "").trim())
      .filter(Boolean)
      .slice(0, 5);
    return { facts, usage: usageFrom(body) };
  }
}

export class OfflineBrain implements CharacterBrain {
  async reply(system: string): Promise<BrainResult> {
    const name = system.split(",")[0].replace(/^You are /, "").trim();
    return {
      reply: {
        dialogue: `[offline mode] ${name} squints at you. "No API key, no alibi. Ask the host to add one."`,
        action: { type: "none" },
      },
      usage: { ...emptyUsage(), calls: 1 },
    };
  }

  async summarize(_i: string, history: Turn[]) {
    return { facts: [`The detective sent ${history.filter((t) => t.role === "user").length} messages.`], usage: emptyUsage() };
  }
}
