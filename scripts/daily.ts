import { loadLibrary } from '../src/lib/library.ts';
import { ask, livePlace, look, summarize } from '../src/lib/monitor.ts';
import { readScores } from '../src/lib/ranking.ts';

// Prints the day in a few lines. The morning task reads it before it looks for news.
const place = { ...livePlace(process.env), pause: 3000 };
const problems = (await Promise.all((['site', 'service', 'needs'] as const).map((check) => look(check, place, true)))).flat();
const [pulses, scores] = await Promise.all([
  ask<Parameters<typeof summarize>[0]['pulses'][number]>(place, 'story_pulse').catch(() => []),
  ask(place, 'quote_scores').then(readScores).catch(() => []),
]);
console.log(summarize({ problems, pulses, scores, stories: [...loadLibrary('content').stories.values()], now: new Date() }));
