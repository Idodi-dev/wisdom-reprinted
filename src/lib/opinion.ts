import { listNames } from './site.ts';

/** 1 and 2 are a story's two sides. 3 is "both have a point". */
export type Side = 1 | 2 | 3;
/** The third choice on every story. */
export const BOTH = 'Both have a point';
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
  placed: [person: string, side: number, quote: string][];
}
/** One person's quotes in the stories the reader voted on, each as "story/quote". */
export interface Match {
  person: string;
  /** On the side the reader chose. */
  matching: string[];
  others: string[];
}
/** Fewer votes than this say too little to name anyone. */
export const ENOUGH_VOTES = 3;

/**
 * Whose quotes match the reader's votes, best match first.
 * One quote that agrees shouldn't beat five of six, so everyone starts from an even guess.
 */
export function matchVoices(stories: StoryVoices[], picks: Record<string, Side>): Match[] {
  const found = new Map<string, Match>();
  for (const { id, placed } of stories) {
    const pick = picks[id];
    // If nobody is quoted in the middle, choosing it says nothing about anyone.
    if (!pick || !placed.some(([, side]) => side === pick)) continue;
    for (const [person, side, quote] of placed) {
      const match = found.get(person) ?? { person, matching: [], others: [] };
      (side === pick ? match.matching : match.others).push(`${id}/${quote}`);
      found.set(person, match);
    }
  }
  const total = ({ matching, others }: Match) => matching.length + others.length;
  const strength = (match: Match) => (match.matching.length + 1) / (total(match) + 2);
  return [...found.values()].sort((a, b) => strength(b) - strength(a) || total(b) - total(a) || a.person.localeCompare(b.person));
}

/** The best match, and anyone exactly level with it. */
export function bestMatches(matches: Match[]): Match[] {
  const [first] = matches;
  return first?.matching.length ? matches.filter(({ matching, others }) => matching.length === first.matching.length && others.length === first.others.length) : [];
}

/** The sentence at the top of "Your matches". */
export function answerFor(votes: number, names: string[]): string {
  const missing = ENOUGH_VOTES - votes;
  if (missing > 0) return `Vote on ${missing}${votes ? ' more' : ''} ${missing === 1 ? 'story' : 'stories'} below to see your matches.`;
  if (!names.length) return 'No quotes here match your votes yet. Vote on more stories.';
  if (names.length > 5) return `${names.length} people are tied for your best match. Vote on more stories to narrow it down.`;
  return `After ${votes} votes, your best ${names.length === 1 ? 'match is' : 'matches are'} ${listNames(names)}.`;
}
