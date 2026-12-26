import { readFileSync } from 'node:fs';
import { loadLibrary } from './library.ts';
import { readScores, type Score } from './ranking.ts';
import type { Library, Person, Quote, Story } from './schema.ts';

let cached: Library | undefined;

/** The site's content. Read again on every request while developing, so edits show up. */
export function getLibrary(): Library {
  if (cached && import.meta.env.PROD) return cached;
  return (cached = loadLibrary(process.env.CONTENT_DIR ?? 'content'));
}

/** Reader scores for one story, as of this build. Empty when there are none, so our own order stands. */
export function getScores(storyId: string): Map<string, Score> {
  let saved: unknown;
  try {
    saved = JSON.parse(readFileSync(process.env.SCORES_FILE ?? '.scores.json', 'utf8'));
  } catch {
    return new Map();
  }
  return new Map(readScores(saved).filter((score) => score.story === storyId).map((score) => [score.quote, score]));
}

export function newestFirst(stories: Iterable<Story>): Story[] {
  return [...stories].sort((a, b) => b.eventDate.localeCompare(a.eventDate) || a.id.localeCompare(b.id));
}

/** Everyone quoted in a story, oldest first, with the quotes that are used. */
export function speakers(): { person: Person; quotes: Quote[] }[] {
  const { people, quotes, stories } = getLibrary();
  const used = new Set([...stories.values()].flatMap((story) => story.groups.flatMap((group) => group.replies.map((reply) => reply.quote))));
  return [...people.values()]
    .map((person) => ({ person, quotes: [...quotes.values()].filter((quote) => quote.person === person.id && used.has(quote.id)) }))
    .filter((speaker) => speaker.quotes.length > 0)
    .sort((a, b) => a.person.born - b.person.born);
}
