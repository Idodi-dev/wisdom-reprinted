import { writeFileSync } from 'node:fs';
import { needsRecheck, readScores, type Score } from '../src/lib/ranking.ts';

// Saves the readers' scores for the next build. If anything goes wrong, the site uses its own order,
// so a paused or broken service never stops the site from being published.
const { PUBLIC_COMMUNITY_URL: url, PUBLIC_COMMUNITY_KEY: key } = process.env;

let scores: Score[] = [];
try {
  if (!url || !key) throw new Error('the community service is not set up');
  const response = await fetch(`${url}/rest/v1/rpc/quote_scores`, {
    method: 'POST',
    headers: { apikey: key, 'Content-Type': 'application/json' },
    body: '{}',
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`the service answered ${response.status}`);
  scores = readScores(await response.json());
} catch (error) {
  console.warn(`No reader scores, so quotes stay in our order: ${(error as Error).message}.`);
}
writeFileSync('.scores.json', JSON.stringify(scores, null, 2));
console.log(`${scores.length} quotes have reader scores.`);
for (const { story, quote, fits, total } of needsRecheck(scores)) {
  console.log(`Check again: ${quote} in ${story}. Only ${fits} of ${total} readers say it fits.`);
}
