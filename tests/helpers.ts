import type { BrainResult, CharacterBrain } from "../src/brain";
import { emptyUsage, type Action, type ModelReply, type Turn } from "../src/types";

/** Scripted brain: queue replies; records every prompt it receives. */
export class FakeBrain implements CharacterBrain {
  queue: (ModelReply | null)[] = [];
  calls: { system: string; context: string; history: Turn[]; message: string }[] = [];
  summaries = 0;

  say(dialogue: string, action: Partial<Action> = {}): this {
    this.queue.push({ dialogue, action: { type: "none", ...action } as Action });
    return this;
  }

  async reply(system: string, context: string, history: Turn[], message: string): Promise<BrainResult> {
    this.calls.push({ system, context, history: [...history], message });
    const reply = this.queue.length ? this.queue.shift()! : { dialogue: "...", action: { type: "none" as const } };
    return { reply, usage: { ...emptyUsage(), input_tokens: 1000, output_tokens: 50, calls: 1 } };
  }

  async summarize() {
    this.summaries += 1;
    return { facts: ["summary fact"], usage: { ...emptyUsage(), input_tokens: 500, output_tokens: 40, calls: 1 } };
  }
}

/** A case the generator might return, for the family Nana, Dave, Mia, Jake. Culprit: dave. */
export function fakeGeneratedCase(culprit = "dave") {
  return {
    title: "The Great Gravy Heist",
    intro: "Christmas Eve at Nana's. The gravy boat is gone. Four suspects, one detective.",
    truth: `${culprit} hid the gravy boat to win the cook-off.`,
    timeline: [{ time: "6:00 p.m.", event: "Gravy made", witnesses: ["nana"] }],
    suspects: ["nana", "dave", "mia", "jake"].map((id) => ({
      id,
      name: id[0].toUpperCase() + id.slice(1),
      role: `the ${id}`,
      personality: "funny",
      catchphrase: "Not me!",
      knows: [`${id} knows things`],
      secret: "ate the cookies",
      lies: ["was asleep"],
      tells: ["sweats"],
      will_reveal:
        id === "nana"
          ? [{ clue_id: "gravy_drips", condition: "when asked about the kitchen" }]
          : id === "mia"
            ? [{ clue_id: "apron", condition: "when asked about outfits" }]
            : id === "jake"
              ? [{ clue_id: "boat_photo", condition: "when teased" }, { clue_id: "red_herring", condition: "anytime" }]
              : [],
      deflection: "Next question.",
      confession_line: id === culprit ? "Fine! I did it for the trophy!" : "",
    })),
    clues: [
      { id: "empty_shelf", name: "Empty Shelf", source: ["start"], description: "The gravy boat's spot is empty.", points_to: "theft", key: false },
      { id: "gravy_drips", name: "Gravy Drips", source: ["nana"], description: "Drips lead to the garage.", points_to: culprit, key: true },
      { id: "apron", name: "Stained Apron", source: ["mia"], description: "An apron covered in gravy.", points_to: culprit, key: true },
      { id: "boat_photo", name: "Boat Photo", source: ["jake"], description: "A photo of the boat in a car.", points_to: culprit, key: true },
      { id: "red_herring", name: "Mia's Spoon", source: ["jake"], description: "Mia licked a spoon.", points_to: "mia", key: false },
    ],
    ending_win: "The gravy is saved!",
    wrong_accusations: [
      { suspect_id: "nana", text: "Nana is outraged." },
      { suspect_id: "mia", text: "Mia demands a lawyer." },
      { suspect_id: "jake", text: "Jake cries." },
    ],
    ending_out_of_time: "Dinner is served dry.",
  };
}

export const familySetup = () => ({
  members: [
    { name: "Nana", about: "cheats at cards" },
    { name: "Dave", about: "always late" },
    { name: "Mia", about: "influencer" },
    { name: "Jake", about: "eats everything" },
  ],
  scene: "Christmas Eve at Nana's",
  theme: "cozy",
  difficulty: "easy" as const,
  humour: "grownups" as const,
});

/** A fetch stub that answers the Anthropic API with queued JSON bodies. */
export function fakeFetch(bodies: unknown[], status = 200) {
  const requests: any[] = [];
  const fn = async (_url: string, init: RequestInit) => {
    requests.push(JSON.parse(String(init.body)));
    const next = bodies.shift();
    return new Response(JSON.stringify(next), { status });
  };
  return { fn, requests };
}

export const toolBody = (name: string, input: unknown) => ({
  content: [{ type: "tool_use", name, input }],
  usage: { input_tokens: 2000, output_tokens: 3000 },
});
