import { test } from "node:test";
import assert from "node:assert/strict";
import { generateCase } from "../src/generate";
import { fakeGeneratedCase, familySetup, toolBody } from "./helpers";

const pickDave = () => 0.3;

test("falls back to the chat model when the writing model is rejected", async () => {
  const requests: any[] = [];
  const fetchFn = async (_url: string, init: RequestInit) => {
    const req = JSON.parse(String(init.body));
    requests.push(req);
    if (req.model === "big-model")
      return new Response(JSON.stringify({ error: { message: "model: big-model not found" } }), { status: 404 });
    return new Response(JSON.stringify(toolBody("create_case", fakeGeneratedCase("dave"))));
  };
  const { case: c } = await generateCase("key", familySetup(), "ABC123", {
    fetchFn, model: "big-model", fallbackModel: "small-model", random: pickDave,
  });
  assert.equal(c.culprit, "dave");
  assert.deepEqual(requests.map((r) => r.model), ["big-model", "small-model"]);
});

test("a bad key is not retried on the fallback", async () => {
  let calls = 0;
  const fetchFn = async () => {
    calls++;
    return new Response(JSON.stringify({ error: { message: "invalid x-api-key" } }), { status: 401 });
  };
  await assert.rejects(
    generateCase("bad", familySetup(), "X", { fetchFn, model: "a", fallbackModel: "b", random: pickDave }),
    (e: any) => e.status === 401,
  );
  assert.equal(calls, 1);
});

test("host sees the AI's error message", async () => {
  const { handleApi } = await import("../src/index");
  const { MemoryStore } = await import("../src/store");
  const { FakeBrain } = await import("./helpers");
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response(JSON.stringify({ error: { message: "Overloaded" } }), { status: 529 })) as any;
  try {
    const res = await handleApi(
      new Request("https://x.test/api/mysteries", {
        method: "POST",
        body: JSON.stringify({ pin: "1", setup: familySetup() }),
      }),
      { HOST_PIN: "1", ANTHROPIC_API_KEY: "k" } as any,
      new MemoryStore(),
      new FakeBrain(),
    );
    assert.equal(res.status, 502);
    assert.match(((await res.json()) as any).detail, /AI error \(529\): Overloaded/);
  } finally {
    globalThis.fetch = realFetch;
  }
});
