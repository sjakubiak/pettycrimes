import { test } from "node:test";
import assert from "node:assert/strict";
import { assembleCase, generateCase, prepare } from "../src/generate";
import { caseProblems } from "../src/caseFile";
import { fakeGeneratedCase, familySetup, toolBody } from "./helpers";

const pickDave = () => 0.3;

test("messy model output is repaired into a playable case", () => {
  const setup = { ...familySetup(), difficulty: "hard" as const }; // wants 3 key cards
  const raw: any = fakeGeneratedCase("dave");
  raw.suspects = raw.suspects.filter((s: any) => s.id !== "jake"); // dropped a family member
  raw.suspects.find((s: any) => s.id === "dave").confession_line = ""; // no confession
  raw.suspects.find((s: any) => s.id === "nana").will_reveal = [{ clue_id: "apron", condition: "x" }]; // not her clue
  raw.clues.push({ id: "ghost", name: "Ghost", source: ["santa"], description: "?", points_to: "?", key: true }); // unknown source
  raw.clues.push({ id: "", name: "Second Shelf", source: ["mia"], description: "?", points_to: "?", key: false }); // no id
  raw.ending_win = "";

  const c = assembleCase(raw, setup, prepare(setup, pickDave), "ABC123");
  assert.deepEqual(caseProblems(c), []);
  assert.deepEqual(c.suspects.map((s) => s.name), ["Nana", "Dave", "Mia", "Jake"]);
  assert.ok(c.suspects.find((s) => s.id === "dave")!.confession_line);
  assert.ok(!c.clues.some((x) => x.id === "ghost"));
  assert.ok(c.clues.some((x) => x.id === "second_shelf"));
  // gravy_drips lost its revealer (Nana's entry was wrong), so it was reassigned to her
  assert.ok("gravy_drips" in c.suspects.find((s) => s.id === "nana")!.will_reveal);
  // only boat_photo (Jake, now a stub) lost its revealer too; it is reassigned to Jake
  assert.ok("boat_photo" in c.suspects.find((s) => s.id === "jake")!.will_reveal);
  assert.ok(c.endings.win);
  assert.ok(c.confession.min_cards <= 3);
});

test("cut-off answers are retried with a shorter-please note", async () => {
  const requests: any[] = [];
  const bodies = [
    { stop_reason: "max_tokens", content: [{ type: "tool_use", name: "create_case", input: {} }] },
    toolBody("create_case", fakeGeneratedCase("dave")),
  ];
  const fetchFn = async (_u: string, init: RequestInit) => {
    requests.push(JSON.parse(String(init.body)));
    return new Response(JSON.stringify(bodies.shift()));
  };
  const { case: c } = await generateCase("k", familySetup(), "X", { fetchFn, random: pickDave });
  assert.equal(c.culprit, "dave");
  assert.match(requests[1].messages[0].content, /too long/);
  assert.equal(requests[0].max_tokens, 16000);
});

test("failure message includes the reasons", async () => {
  const bad = fakeGeneratedCase("dave");
  bad.clues = bad.clues.map((x) => ({ ...x, key: false }));
  const fetchFn = async () => new Response(JSON.stringify(toolBody("create_case", bad)));
  await assert.rejects(
    generateCase("k", familySetup(), "X", { fetchFn, random: pickDave }),
    /tinsel.*Details: only 0 key clues/,
  );
});
