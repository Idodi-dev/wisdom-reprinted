import { writeFileSync } from 'node:fs';
import { ask, livePlace } from '../src/lib/monitor.ts';
import { needsRecheck, readScores, type Score } from '../src/lib/ranking.ts';

// Saves the readers' scores for the next build. If anything goes wrong, the site uses its own order,
// so a paused or broken service never stops the site from being published.
const place = livePlace(process.env);

let scores: Score[] = [];
try {
  if (!place.url || !place.key) throw new Error('the community service is not set up');
  scores = readScores(await ask(place, 'quote_scores'));
} catch (error) {
  console.warn(`No reader scores, so quotes stay in our order: ${(error as Error).message}.`);
}
writeFileSync('.scores.json', JSON.stringify(scores, null, 2));
console.log(`${scores.length} quotes have reader scores.`);
for (const { story, quote, fits, total } of needsRecheck(scores)) {
  console.log(`Check again: ${quote} in ${story}. Only ${fits} of ${total} readers say it's relevant.`);
}
