import { listNames } from './site.ts';

/** 1 and 2 are a story's two sides. 3 is "both have a point". */
export type Side = 1 | 2 | 3;
export interface Totals {
  side1: number;
  side2: number;
  both: number;
}

/** Whole percentages for side 1, side 2 and the middle, which always add up to 100. */
export function shares({ side1, side2, both }: Totals): [number, number, number] {
  const total = side1 + side2 + both;
  if (!total) return [0, 0, 0];
  const exact = [side1, side2, both].map((count) => (count / total) * 100);
  const whole = exact.map(Math.floor);
  const missing = 100 - whole.reduce((a, b) => a + b);
  // Give what rounding lost to the shares that lost the most.
  const order = [0, 1, 2].sort((a, b) => exact[b]! - whole[b]! - (exact[a]! - whole[a]!));
  for (const i of order.slice(0, missing)) whole[i]!++;
  return whole as [number, number, number];
}

/** One story's quotes: who said each one, and which side it is on. */
export interface StoryVoices {
  id: string;
  placed: [person: string, side: number][];
}
export interface Match {
  person: string;
  /** Quotes on the reader's side, out of all of this person's quotes in the stories the reader voted on. */
  agree: number;
  total: number;
}
/** Fewer votes than this say too little to name anyone. */
export const ENOUGH_VOTES = 3;

/**
 * Whose words back up the reader's votes, best match first.
 * One quote that agrees shouldn't beat five of six, so everyone starts from an even guess.
 */
export function matchVoices(stories: StoryVoices[], picks: Record<string, Side>): Match[] {
  const found = new Map<string, Match>();
  for (const { id, placed } of stories) {
    const pick = picks[id];
    // If nobody is quoted in the middle, choosing it says nothing about anyone.
    if (!pick || !placed.some(([, side]) => side === pick)) continue;
    for (const [person, side] of placed) {
      const match = found.get(person) ?? { person, agree: 0, total: 0 };
      match.total++;
      if (side === pick) match.agree++;
      found.set(person, match);
    }
  }
  const strength = ({ agree, total }: Match) => (agree + 1) / (total + 2);
  return [...found.values()].sort((a, b) => strength(b) - strength(a) || b.total - a.total || a.person.localeCompare(b.person));
}

/** The best match, and anyone exactly level with it. */
export function bestMatches(matches: Match[]): Match[] {
  const [first] = matches;
  return first?.agree ? matches.filter(({ agree, total }) => agree === first.agree && total === first.total) : [];
}

/** The sentence at the top of "Who do you side with?". */
export function answerFor(votes: number, names: string[]): string {
  const missing = ENOUGH_VOTES - votes;
  if (missing > 0) return `Vote on ${missing}${votes ? ' more' : ''} ${missing === 1 ? 'story' : 'stories'} below to see whose words back you up.`;
  if (!names.length) return 'None of the quotes here are on your side so far. Vote on more stories.';
  if (names.length > 5) return `${names.length} people are level so far. Vote on more stories to tell them apart.`;
  return `After ${votes} votes, you side most with ${listNames(names)}.`;
}
