// Cloudflare Worker entry: JSON API under /api/*, static files from ./public for everything else.

import { AnthropicBrain, CHAT_MODEL, ClaudeError, GEN_MODEL, OfflineBrain, type CharacterBrain } from "./brain";
import { GameError, GameService } from "./game";
import { generateCase, GenerationFailed, MAX_MEMBERS, MIN_MEMBERS } from "./generate";
import { cleanSetupText, InputRejected } from "./guardrails";
import { D1Store, type D1Like, type Store } from "./store";
import { DIFFICULTY, THEMES } from "./style";
import type { Difficulty, Humour, Setup } from "./types";

export const VERSION = "0.2.2";

export interface Env {
  DB: D1Like;
  ASSETS: { fetch(request: Request): Promise<Response> };
  ANTHROPIC_API_KEY?: string;
  HOST_PIN?: string;
  CHAT_MODEL?: string;
  GEN_MODEL?: string;
  DEBUG?: string;
}

const json = (data: unknown, status = 200): Response =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

const fail = (message: string, status = 400): Response => json({ detail: message }, status);

async function body(request: Request): Promise<Record<string, any>> {
  try {
    const data = await request.json();
    return data && typeof data === "object" ? (data as Record<string, any>) : {};
  } catch {
    return {};
  }
}

/** Constant-time comparison so the PIN can't be guessed by timing. */
export function samePin(given: unknown, expected: string | undefined): boolean {
  if (!expected || typeof given !== "string") return false;
  const enc = new TextEncoder();
  const a = enc.encode(given.trim());
  const b = enc.encode(expected.trim());
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
}

export function parseSetup(raw: Record<string, any>): Setup {
  const members = (Array.isArray(raw.members) ? raw.members : [])
    .map((m: any) => ({ name: cleanSetupText(m?.name, 30), about: cleanSetupText(m?.about, 120) }))
    .filter((m: { name: string }) => m.name);
  const names = new Set(members.map((m: { name: string }) => m.name.toLowerCase()));
  if (members.length < MIN_MEMBERS || members.length > MAX_MEMBERS)
    throw new InputRejected(`Add between ${MIN_MEMBERS} and ${MAX_MEMBERS} family members.`);
  if (names.size !== members.length) throw new InputRejected("Each family member needs a different name.");
  const difficulty: Difficulty = raw.difficulty in DIFFICULTY ? raw.difficulty : "easy";
  const humour: Humour = ["family", "cheeky", "grownups"].includes(raw.humour) ? raw.humour : "cheeky";
  const theme = typeof raw.theme === "string" && raw.theme in THEMES ? raw.theme : "cozy";
  return { members, scene: cleanSetupText(raw.scene, 300), theme, difficulty, humour };
}

function brainFor(env: Env): CharacterBrain {
  return env.ANTHROPIC_API_KEY
    ? new AnthropicBrain(env.ANTHROPIC_API_KEY.trim(), env.CHAT_MODEL || CHAT_MODEL)
    : new OfflineBrain();
}

export async function handleApi(request: Request, env: Env, store: Store, brain: CharacterBrain): Promise<Response> {
  const url = new URL(request.url);
  const parts = url.pathname.replace(/^\/api\/?/, "").split("/").filter(Boolean);
  const method = request.method;
  const game = new GameService(store, brain);

  try {
    // POST /api/mysteries  (host only)
    if (method === "POST" && parts.length === 1 && parts[0] === "mysteries") {
      const data = await body(request);
      if (!env.HOST_PIN) return fail("The host PIN isn't set up on the server yet.", 500);
      if (!samePin(data.pin, env.HOST_PIN)) return fail("That host PIN isn't right.", 403);
      if (!env.ANTHROPIC_API_KEY) return fail("The AI key isn't set up on the server yet.", 500);
      const setup = parseSetup(data.setup ?? {});
      try {
        const code = await game.createMystery(setup, async (s, c) =>
          (
            await generateCase(env.ANTHROPIC_API_KEY!.trim(), s, c, {
              model: env.GEN_MODEL || GEN_MODEL,
              fallbackModel: env.CHAT_MODEL || CHAT_MODEL,
            })
          ).case,
        );
        return json({ code });
      } catch (e) {
        // Only the host (who knows the PIN) reaches this, so show the real reason.
        if (e instanceof ClaudeError) {
          console.error("case writer failed", e.status, e.message);
          return fail(`The mystery writer hit an AI error (${e.status}): ${e.message}`, 502);
        }
        throw e;
      }
    }
    // GET /api/mysteries/:code
    if (method === "GET" && parts[0] === "mysteries" && parts.length === 2) {
      return json(await game.mysteryInfo(parts[1]));
    }
    // GET /api/mysteries/:code/leaderboard
    if (method === "GET" && parts[0] === "mysteries" && parts[2] === "leaderboard") {
      return json({ entries: await game.leaderboard(parts[1]) });
    }
    // POST /api/mysteries/:code/join
    if (method === "POST" && parts[0] === "mysteries" && parts[2] === "join") {
      const data = await body(request);
      const state = await game.join(parts[1], String(data.player ?? ""));
      return json(await game.view(state.id));
    }
    // GET /api/sessions/:id
    if (method === "GET" && parts[0] === "sessions" && parts.length === 2) {
      return json(await game.view(parts[1]));
    }
    // POST /api/sessions/:id/chat
    if (method === "POST" && parts[0] === "sessions" && parts[2] === "chat") {
      const data = await body(request);
      const reply = await game.chat(parts[1], String(data.suspect_id ?? ""), String(data.message ?? ""), data.evidence_id ?? null);
      return json({ reply, session: await game.view(parts[1]) });
    }
    // POST /api/sessions/:id/accuse
    if (method === "POST" && parts[0] === "sessions" && parts[2] === "accuse") {
      const data = await body(request);
      const result = await game.accuse(parts[1], String(data.suspect_id ?? ""));
      return json({ result, session: await game.view(parts[1]) });
    }
    // GET /api/sessions/:id/usage  (debug only)
    if (method === "GET" && parts[0] === "sessions" && parts[2] === "usage" && env.DEBUG === "1") {
      return json(await game.usage(parts[1]));
    }
    if (method === "GET" && parts[0] === "health") return json({ ok: true, ai: Boolean(env.ANTHROPIC_API_KEY), version: VERSION });
    return fail("Not found", 404);
  } catch (e) {
    if (e instanceof GameError) return fail(e.message, e.status);
    if (e instanceof InputRejected) return fail(e.message, 400);
    if (e instanceof GenerationFailed) return fail(e.message, 502);
    if (e instanceof ClaudeError) {
      console.error("anthropic error", e.status, e.message);
      if (e.status === 401) return fail("The AI key on the server isn't valid.", 502);
      if (e.status === 429 || e.status === 529) return fail("The suspects are overwhelmed. Try again in a moment.", 503);
      return fail("The suspects went quiet. Try again.", 502);
    }
    console.error(e);
    return fail("Something went wrong. Try again.", 500);
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) return handleApi(request, env, new D1Store(env.DB), brainFor(env));
    return env.ASSETS.fetch(request);
  },
};
