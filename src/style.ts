// Shared tone settings: humour levels, audience, themes and difficulty rules.

import type { Difficulty, Humour, Rank } from "./types";

export const HUMOUR_RULES: Record<Humour, string> = {
  family: `Humour level: FAMILY (all ages). Silly, punny, slapstick and playful roasts.
No swearing and no innuendo at all.`,
  cheeky: `Humour level: CHEEKY (PG-13). Witty and a bit sassy. Light innuendo and mild swearing
("damn", "hell", "crap", "sus") are fine when they fit the character.`,
  grownups: `Humour level: GROWN-UPS' TABLE. Saucier: double entendres and innuendo that sail over
younger heads, bolder roasts, and moderate swearing ("damn", "hell", "ass", "crap", "bloody",
"piss off", "what the actual hell"). Still NO f-words, NO explicit sexual content or descriptions,
and nothing a 17-year-old in the room would make the whole table cringe at.`,
};

export const AUDIENCE = `AUDIENCE: a real family playing together at Christmas, ages from 17 to 75.
Write jokes that land across generations: mix a little of what teens and twenty-somethings say
("no cap", "it's giving", "main character energy") with classic jokes, dad jokes and references
grandparents will get. Never mock age, weight, appearance, health, money, religion or anything hurtful.
Roasts are affectionate, the kind people retell at dinner next year.`;

export const REAL_PEOPLE = `The suspects are REAL family members who are playing this game.
Base each character on their name and any fun fact given. Exaggerate their quirks for comedy,
lovingly. The culprit's motive must be funny and sympathetic, never genuinely bad or embarrassing
in a way that would hurt their feelings.`;

/** Suspect-facing version: says nothing about who did it. */
export const REAL_PEOPLE_IN_CHARACTER = `You are playing a REAL family member who is in the room playing this game.
Exaggerate your quirks for comedy, lovingly. Roast others affectionately, never hurtfully.`;

export const THEMES: Record<string, string> = {
  cozy: "Cozy family Christmas at home: tree, stockings, too much food, someone asleep on the couch.",
  northpole: "The North Pole workshop: elves, reindeer stables, Santa's naughty-or-nice list, conveyor belts of toys.",
  chalet: "A snowed-in ski chalet: hot tub, fireplace, après-ski, a broken snowmobile, everyone stuck inside.",
  victorian: "A Victorian Christmas manor: candlelight, a grand dining hall, a butler's pantry, secret passages, a pudding.",
  cruise: "A holiday cruise ship: buffet, karaoke lounge, captain's dinner, a tropical Christmas on deck.",
};

export interface DifficultyRules {
  label: string;
  crime: string;
  budget: number;
  minCards: number;
  keyClues: number;
  redHerrings: number;
  suspectStyle: string;
}

export const DIFFICULTY: Record<Difficulty, DifficultyRules> = {
  easy: {
    label: "Easy",
    crime:
      "a PETTY crime: something small that feels enormous to the victim (the last mince pie, a stocking, the TV remote, a beloved ugly ornament).",
    budget: 60,
    minCards: 2,
    keyClues: 3,
    redHerrings: 1,
    suspectStyle: "Suspects crack fairly easily and let clues slip when asked sensible questions.",
  },
  medium: {
    label: "Medium",
    crime:
      "a BIGGER crime: sabotage or theft that threatens Christmas (the turkey vanished, the presents were swapped, the tree was knocked down, the secret family recipe was stolen).",
    budget: 50,
    minCards: 2,
    keyClues: 4,
    redHerrings: 2,
    suspectStyle: "Suspects deflect more and need a good reason or some pressure before revealing clues.",
  },
  hard: {
    label: "Hard",
    crime:
      "a BIG HEIST: a serious, carefully planned theft of something valuable (a family heirloom, the entire pile of presents, the jewellery, the prize money). Nobody gets hurt.",
    budget: 40,
    minCards: 3,
    keyClues: 5,
    redHerrings: 3,
    suspectStyle:
      "Suspects are evasive, everyone has a convincing secret, and clues only come out when the player asks precise questions or confronts them with evidence.",
  },
};

export function ranksFor(budget: number): Rank[] {
  return [
    { max_messages: Math.floor(budget / 3), title: "Christmas Miracle Detective" },
    { max_messages: Math.floor((budget * 2) / 3), title: "Certified Snoop" },
    { max_messages: budget, title: "Lucky Guess" },
  ];
}
