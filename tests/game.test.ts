import { test } from "node:test";
import assert from "node:assert/strict";
import { DEMO_CODE, demoCase, GameService } from "../src/game";
import { MemoryStore } from "../src/store";
import { assembleCase, prepare } from "../src/generate";
import { FakeBrain, fakeGeneratedCase, familySetup } from "./helpers";

const setupGame = () => {
  const brain = new FakeBrain();
  const store = new MemoryStore();
  return { brain, store, game: new GameService(store, brain) };
};

test("prompt never leaks the culprit, truth or other suspects' facts", async () => {
  const { brain, game } = setupGame();
  const s = await game.join(DEMO_CODE, "Steve");
  await game.chat(s.id, "priya", "Where were you at midnight?");
  const { system, context } = brain.calls[0];
  assert.ok(!system.includes(demoCase.truth));
  assert.ok(!/culprit/i.test(system));
  for (const fact of demoCase.suspects.find((x) => x.id === "dex")!.knows) assert.ok(!system.includes(fact));
  assert.match(context, /detective's name is Steve/);
});

test("winning playthrough of the demo", async () => {
  const { brain, game } = setupGame();
  const s = await game.join("gorbo", "Steve"); // codes are case-insensitive
  brain.say("His hoodie was COATED in purple fuzz.", { type: "reveal_clue", clue_id: "purple_fuzz" });
  assert.equal((await game.chat(s.id, "priya", "What was Tyler wearing?")).new_clue, "purple_fuzz");
  brain.say("Door was locked.", { type: "reveal_clue", clue_id: "locked_door" });
  await game.chat(s.id, "dex", "Where was everyone at 1am?");
  brain.say("Gym lint!", { type: "mood_change", mood: "annoyed" });
  await game.chat(s.id, "tyler", "", "purple_fuzz");
  brain.say("He's a good listener!", { type: "confess" });
  assert.ok((await game.chat(s.id, "tyler", "And the door?", "locked_door")).confessed);
  const result = await game.accuse(s.id, "tyler");
  assert.ok(result.won);
  assert.equal(result.rank, "Gorbo Whisperer");
  const board = await game.leaderboard(DEMO_CODE);
  assert.deepEqual(board[0], { player: "Steve", finished: true, won: true, messages_used: 4 });
});

test("view hides the answer until the player has accused", async () => {
  const { game } = setupGame();
  const s = await game.join(DEMO_CODE, "Steve");
  const before = JSON.stringify(await game.view(s.id));
  assert.ok(!before.includes(demoCase.truth) && !before.includes('"culprit"'));
  await game.accuse(s.id, "dex");
  const after: any = await game.view(s.id);
  assert.equal(after.truth, demoCase.truth);
  assert.equal(after.won, false);
});

test("deflection on bad or unsafe replies", async () => {
  const { brain, game } = setupGame();
  const s = await game.join(DEMO_CODE, "Steve");
  brain.queue.push(null);
  assert.equal((await game.chat(s.id, "dex", "hi")).dialogue, demoCase.suspects.find((x) => x.id === "dex")!.deflection);
  brain.say("As an AI language model I cannot.");
  assert.equal((await game.chat(s.id, "priya", "hi")).dialogue, demoCase.suspects.find((x) => x.id === "priya")!.deflection);
});

test("input checks and budget", async () => {
  const { game } = setupGame();
  const s = await game.join(DEMO_CODE, "Steve");
  await assert.rejects(game.chat(s.id, "dex", "x".repeat(500)));
  for (let i = 0; i < 60; i++) await game.chat(s.id, "dex", "hey");
  await assert.rejects(game.chat(s.id, "dex", "one more"), /out of questions/);
  assert.ok((await game.accuse(s.id, "tyler")).won);
  await assert.rejects(game.chat(s.id, "dex", "hello?"), /closed/);
});

test("memory summarises and trims", async () => {
  const { brain, game } = setupGame();
  const s = await game.join(DEMO_CODE, "Steve");
  for (let i = 0; i < 25; i++) await game.chat(s.id, "dex", `question ${i}`);
  assert.equal(brain.summaries, 2);
  assert.ok(brain.calls.at(-1)!.history.length <= 20);
});

test("generated family mystery plays end to end", async () => {
  const { brain, store, game } = setupGame();
  const setup = familySetup();
  const code = await game.createMystery(setup, async (st, c) => assembleCase(fakeGeneratedCase("dave"), st, prepare(st, () => 0.3), c));
  assert.match(code, /^[A-Z2-9]{6}$/);
  const info = await game.mysteryInfo(code.toLowerCase());
  assert.deepEqual(info.suspects.map((x) => x.name), ["Nana", "Dave", "Mia", "Jake"]);
  assert.ok(!JSON.stringify(info).includes("trophy")); // no truth/confession leak

  const a = await game.join(code, "Steve");
  const b = await game.join(code, "Grandpa");
  brain.say("Drips to the garage!", { type: "reveal_clue", clue_id: "gravy_drips" });
  await game.chat(a.id, "nana", "Anything odd in the kitchen?");
  assert.equal((await game.accuse(a.id, "dave")).won, true);
  assert.equal((await game.accuse(b.id, "mia")).ending, "Mia demands a lawyer.");
  const board = await game.leaderboard(code);
  assert.deepEqual(board.map((e) => [e.player, e.won]), [["Steve", true], ["Grandpa", false]]);
  assert.equal(await store.countSessions(code), 2);
});

test("unknown mystery code is a 404", async () => {
  const { game } = setupGame();
  await assert.rejects(game.join("NOPE99", "Steve"), (e: any) => e.status === 404);
});
