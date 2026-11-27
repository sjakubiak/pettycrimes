import { test } from "node:test";
import assert from "node:assert/strict";
import { AnthropicBrain, ClaudeError } from "../src/brain";
import { fakeFetch, toolBody } from "./helpers";

test("sends cached system prompt and forced tool, parses reply", async () => {
  const { fn, requests } = fakeFetch([toolBody("respond", { dialogue: "Dex is in the building.", action: { type: "none" } })]);
  const brain = new AnthropicBrain("key", "test-model", fn);
  const r = await brain.reply("SYSTEM", "CTX", [], "hi");
  assert.equal(r.reply?.dialogue, "Dex is in the building.");
  const req = requests[0];
  assert.deepEqual(req.system[0].cache_control, { type: "ephemeral" });
  assert.equal(req.tool_choice.name, "respond");
  assert.deepEqual(req.messages.at(-1), { role: "user", content: "hi" });
});

test("retries once, then gives up", async () => {
  const { fn, requests } = fakeFetch([{ content: [] }, { content: [] }]);
  const r = await new AnthropicBrain("key", "m", fn).reply("S", "C", [], "hi");
  assert.equal(r.reply, null);
  assert.equal(requests.length, 2);
});

test("bad action values are coerced", async () => {
  const { fn } = fakeFetch([toolBody("respond", { dialogue: "ok", action: { type: "explode", mood: "lol" } })]);
  const r = await new AnthropicBrain("key", "m", fn).reply("S", "C", [], "hi");
  assert.deepEqual(r.reply?.action, { type: "none", clue_id: null, mood: null });
});

test("API errors surface with status", async () => {
  const { fn } = fakeFetch([{ error: { message: "invalid x-api-key" } }], 401);
  await assert.rejects(new AnthropicBrain("bad", "m", fn).reply("S", "C", [], "hi"), (e: any) => e instanceof ClaudeError && e.status === 401);
});
