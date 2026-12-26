/** How many readers say a quote fits its story. */
export interface Score {
  story: string;
  quote: string;
  fits: number;
  total: number;
}

/** A quote keeps its place in our order until it has this many votes. */
const ENOUGH = 10;

/**
 * The lower end of the 95% Wilson range: a cautious guess at the true share of "Fits" votes.
 * It counts both the share and the number of votes, so 9 of 10 doesn't beat 85 of 100.
 */
export function fitScore(fits: number, total: number): number {
  if (total === 0) return 0;
  const z = 1.96;
  const share = fits / total;
  const spread = z * Math.sqrt((share * (1 - share) + z ** 2 / (4 * total)) / total);
  return (share + z ** 2 / (2 * total) - spread) / (1 + z ** 2 / total);
}

/** Sort the quotes that have enough votes among the places they hold. The rest don't move. */
export function orderReplies<T extends { quote: string }>(replies: T[], scores: Map<string, Score>): T[] {
  const value = (reply: T) => {
    const { fits, total } = scores.get(reply.quote)!;
    return fitScore(fits, total);
  };
  const isRanked = (reply: T) => (scores.get(reply.quote)?.total ?? 0) >= ENOUGH;
  const ranked = replies.filter(isRanked).sort((a, b) => value(b) - value(a));
  return replies.map((reply) => (isRanked(reply) ? ranked.shift()! : reply));
}

/** Keep only well-formed rows, because this file comes from outside the project. */
export function readScores(body: unknown): Score[] {
  if (!Array.isArray(body)) return [];
  return body.filter((row): row is Score =>
    typeof row?.story === 'string' && typeof row.quote === 'string' &&
    Number.isInteger(row.fits) && Number.isInteger(row.total) && row.fits >= 0 && row.fits <= row.total);
}

/** Quotes that enough readers voted on and fewer than 40% say fit. They stay up, but we check them again. */
export function needsRecheck(scores: Score[]): Score[] {
  return scores.filter(({ fits, total }) => total >= ENOUGH && fits / total < 0.4);
}
