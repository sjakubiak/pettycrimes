import { test } from "node:test";
import assert from "node:assert/strict";
import { demoCase } from "../src/game";
import * as rules from "../src/rules";
import { startingClues } from "../src/caseFile";
import { emptyUsage, type SessionState } from "../src/types";

const c = demoCase;
const fresh = (): SessionState => ({
  id: "s1",
  code: c.id,
  player: "Tester",
  messages_used: 0,
  evidence: startingClues(c),
  suspects: Object.fromEntries(
    c.suspects.map((s) => [s.id, { mood: "calm", history: [], memory: [], turns_since_summary: 0, evidence_shown: [], confessed: false }]),
  ) as SessionState["suspects"],
  accused: null,
  ending: null,
  usage: emptyUsage(),
});

test("reveals own clue once", () => {
  const s = fresh();
  assert.equal(rules.applyAction(c, s, "priya", { type: "reveal_clue", clue_id: "purple_fuzz" }).newClue, "purple_fuzz");
  assert.ok(rules.applyAction(c, s, "priya", { type: "reveal_clue", clue_id: "purple_fuzz" }).rejected);
  assert.equal(s.evidence.filter((e) => e === "purple_fuzz").length, 1);
});

test("cannot reveal someone else's or unknown clue", () => {
  const s = fresh();
  assert.ok(rules.applyAction(c, s, "priya", { type: "reveal_clue", clue_id: "locked_door" }).rejected);
  assert.ok(rules.applyAction(c, s, "dex", { type: "reveal_clue", clue_id: "nope" }).rejected);
  assert.ok(!s.evidence.includes("locked_door"));
});

test("mood is clamped", () => {
  const s = fresh();
  rules.applyAction(c, s, "dex", { type: "mood_change", mood: "furious" as any });
  assert.equal(s.suspects.dex.mood, "annoyed");
});

test("confession rules", () => {
  const s = fresh();
  assert.ok(!rules.applyAction(c, s, "priya", { type: "confess" }).confessed);
  const early = rules.applyAction(c, s, "tyler", { type: "confess" });
  assert.ok(!early.confessed);
  assert.equal(s.suspects.tyler.mood, "panicking");
  s.evidence.push("purple_fuzz", "locked_door");
  rules.showEvidence(s, "tyler", "purple_fuzz");
  rules.showEvidence(s, "tyler", "gorbo_curls_reel"); // not a key card
  assert.ok(!rules.canConfess(c, s, "tyler"));
  rules.showEvidence(s, "tyler", "locked_door");
  assert.ok(rules.applyAction(c, s, "tyler", { type: "confess" }).confessed);
});

test("cannot show evidence you lack", () => {
  assert.throws(() => rules.showEvidence(fresh(), "tyler", "locked_door"));
});

test("one accusation", () => {
  const s = fresh();
  assert.equal(rules.accuse(c, s, "tyler"), "win");
  assert.throws(() => rules.accuse(c, s, "dex"));
  const t = fresh();
  assert.equal(rules.accuse(c, t, "priya"), "accuse_priya");
  assert.throws(() => rules.accuse(c, fresh(), "santa"));
});

test("ranks", () => {
  assert.equal(rules.rankFor(c, 12), "Gorbo Whisperer");
  assert.equal(rules.rankFor(c, 30), "Certified Snoop");
  assert.equal(rules.rankFor(c, 60), "Lucky Guess");
});
