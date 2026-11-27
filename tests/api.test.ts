import { test } from "node:test";
import assert from "node:assert/strict";
import { handleApi, parseSetup, samePin, type Env } from "../src/index";
import { MemoryStore } from "../src/store";
import { FakeBrain, fakeGeneratedCase, familySetup, toolBody } from "./helpers";

const env = (extra: Partial<Env> = {}): Env =>
  ({ DB: null as any, ASSETS: null as any, ANTHROPIC_API_KEY: "sk-ant-api-test", HOST_PIN: "4242", ...extra }) as Env;

const call = async (store: MemoryStore, brain: FakeBrain, method: string, path: string, body?: unknown, e = env()) => {
  const req = new Request(`https://x.test${path}`, {
    method,
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const res = await handleApi(req, e, store, brain);
  return { status: res.status, data: (await res.json()) as any };
};

test("pin comparison", () => {
  assert.ok(samePin("4242", "4242"));
  assert.ok(samePin(" 4242 ", "4242"));
  assert.ok(!samePin("4243", "4242"));
  assert.ok(!samePin("4242", undefined));
});

test("setup validation", () => {
  assert.throws(() => parseSetup({ members: [{ name: "A" }, { name: "B" }] }), /between 3 and 8/);
  assert.throws(() => parseSetup({ members: [{ name: "A" }, { name: "a" }, { name: "C" }] }), /different name/);
  const s = parseSetup({ members: [{ name: "A" }, { name: "B" }, { name: "C" }], difficulty: "nope", theme: "mars" });
  assert.equal(s.difficulty, "easy");
  assert.equal(s.theme, "cozy");
});

test("host creates a mystery, family joins, plays and sees the leaderboard", async () => {
  const store = new MemoryStore();
  const brain = new FakeBrain();

  assert.equal((await call(store, brain, "POST", "/api/mysteries", { pin: "nope", setup: familySetup() })).status, 403);

  const realFetch = globalThis.fetch;
  globalThis.fetch = (async () => new Response(JSON.stringify(toolBody("create_case", fakeGeneratedCase("dave"))))) as any;
  const originalRandom = Math.random;
  try {
    Math.random = () => 0.3; // culprit index 1 = dave
    const created = await call(store, brain, "POST", "/api/mysteries", { pin: "4242", setup: familySetup() });
    assert.equal(created.status, 200, JSON.stringify(created.data));
    const code = created.data.code;

    const info = await call(store, brain, "GET", `/api/mysteries/${code}`);
    assert.equal(info.data.title, "The Great Gravy Heist");

    const joined = await call(store, brain, "POST", `/api/mysteries/${code}/join`, { player: "Steve" });
    const sid = joined.data.session_id;
    assert.equal(joined.data.messages_left, 60);

    brain.say("Drips everywhere!", { type: "reveal_clue", clue_id: "gravy_drips" });
    const chat = await call(store, brain, "POST", `/api/sessions/${sid}/chat`, { suspect_id: "nana", message: "Kitchen?" });
    assert.equal(chat.data.reply.new_clue, "gravy_drips");

    const bad = await call(store, brain, "POST", `/api/sessions/${sid}/chat`, { suspect_id: "santa", message: "hi" });
    assert.equal(bad.status, 400);

    const acc = await call(store, brain, "POST", `/api/sessions/${sid}/accuse`, { suspect_id: "dave" });
    assert.ok(acc.data.result.won);

    const board = await call(store, brain, "GET", `/api/mysteries/${code}/leaderboard`);
    assert.equal(board.data.entries[0].player, "Steve");
  } finally {
    globalThis.fetch = realFetch;
    Math.random = originalRandom;
  }
});

test("usage endpoint only in debug", async () => {
  const store = new MemoryStore();
  const brain = new FakeBrain();
  const sid = (await call(store, brain, "POST", "/api/mysteries/GORBO/join", { player: "S" })).data.session_id;
  assert.equal((await call(store, brain, "GET", `/api/sessions/${sid}/usage`)).status, 404);
  assert.equal((await call(store, brain, "GET", `/api/sessions/${sid}/usage`, undefined, env({ DEBUG: "1" }))).status, 200);
});
