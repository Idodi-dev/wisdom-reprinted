import { loadLibrary } from './library.ts';
import type { Library, Story } from './schema.ts';

let cached: Library | undefined;

/** The site's content. Read again on every request while developing, so edits show up. */
export function getLibrary(): Library {
  if (cached && import.meta.env.PROD) return cached;
  return (cached = loadLibrary(process.env.CONTENT_DIR ?? 'content'));
}

export function newestFirst(stories: Iterable<Story>): Story[] {
  return [...stories].sort((a, b) => b.eventDate.localeCompare(a.eventDate) || a.id.localeCompare(b.id));
}
