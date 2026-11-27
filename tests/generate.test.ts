import { test } from "node:test";
import assert from "node:assert/strict";
import { assembleCase, generateCase, generationPrompt, prepare, slug } from "../src/generate";
import { caseProblems } from "../src/caseFile";
import { fakeFetch, fakeGeneratedCase, familySetup, toolBody } from "./helpers";

const pickDave = () => 0.3; // index 1 of 4 members

test("slugs are unique", () => {
  const taken = new Set<string>();
  assert.equal(slug("Nana", taken), "nana");
  assert.equal(slug("Nana", taken), "nana_2");
  assert.equal(slug("Zoë O'Brien", taken), "zoe_o_brien");
});

test("code picks the culprit, not the model", () => {
  const prep = prepare(familySetup(), pickDave);
  assert.equal(prep.culprit, "dave");
  const { system, user } = generationPrompt(familySetup(), prep);
  assert.match(system, /culprit is the suspect with id 'dave'/);
  assert.match(system, /GROWN-UPS' TABLE/);
  assert.match(system, /ages from 17 to 75/);
  assert.match(user, /cheats at cards/);
});

test("hard mode asks for a heist with more evidence", () => {
  const setup = { ...familySetup(), difficulty: "hard" as const };
  const { system } = generationPrompt(setup, prepare(setup, pickDave));
  assert.match(system, /BIG HEIST/);
  assert.match(system, /At least 3 key clues/);
});

test("assembled case is playable and rules come from code", () => {
  const setup = familySetup();
  const prep = prepare(setup, pickDave);
  const raw = { ...fakeGeneratedCase("dave"), culprit: "nana" }; // model tries to change the culprit
  raw.suspects[0].name = "Grandma Hacker"; // and rename someone
  const c = assembleCase(raw, setup, prep, "ABC123");
  assert.deepEqual(caseProblems(c), []);
  assert.equal(c.culprit, "dave");
  assert.equal(c.suspects[0].name, "Nana");
  assert.equal(c.message_budget, 60);
  assert.deepEqual(c.confession.requires_any.sort(), ["apron", "boat_photo", "gravy_drips"]);
  assert.equal(c.suspects.find((s) => s.id === "nana")!.confession_line, null);
  assert.equal(c.endings.accuse_mia, "Mia demands a lawyer.");
});

test("generateCase retries once with feedback when the case is unsolvable", async () => {
  const bad = fakeGeneratedCase("dave");
  bad.clues = bad.clues.map((x) => ({ ...x, key: false })); // no key clues
  const { fn, requests } = fakeFetch([toolBody("create_case", bad), toolBody("create_case", fakeGeneratedCase("dave"))]);
  const { case: c, usage } = await generateCase("key", familySetup(), "ABC123", { fetchFn: fn, random: pickDave });
  assert.equal(c.culprit, "dave");
  assert.equal(requests.length, 2);
  assert.match(requests[1].messages[0].content, /previous attempt had these problems/);
  assert.equal(usage.calls, 2);
  assert.equal(requests[0].tool_choice.name, "create_case");
});

test("generateCase gives up after two bad attempts", async () => {
  const { fn } = fakeFetch([{ content: [] }, { content: [] }]);
  await assert.rejects(generateCase("key", familySetup(), "X", { fetchFn: fn, random: pickDave }));
});
