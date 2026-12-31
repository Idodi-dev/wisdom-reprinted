/** Lowercase words without punctuation or accents. "Epstein's" is "epstein". */
const split = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/['’]s\b/g, '').split(/[^a-z0-9]+/).filter(Boolean);

const ENDING = /(?<=^.{3,})(?:ations?|ants?|ional|ial|ions?|ings?|ments?|ness|less|ful|ers?|ies|ity|ed|es|al|ly|y|(?<!s)s|e)$/;
/** The part that stays the same: "voting", "votes" and "voter" all become "vot". */
const base = (word: string) => word.replace(ENDING, '').replace(ENDING, '');

/**
 * How a word the search tool found relates to the one the reader typed.
 * When a word isn't on the site, the tool shortens it until something fits, so "inflation" finds every "in".
 */
export function compare(found: string, typed: string): 'same' | 'longer' | undefined {
  const parts = split(found);
  if (parts.some((part) => base(part) === base(typed) || (part.length > 5 && typed.startsWith(part)))) return 'same';
  return parts.some((part) => part.startsWith(typed)) ? 'longer' : undefined;
}

const SMALL = new Set('a about an and are as at be been by can could did do does for from had has have he her his how i in is it its me my of on or our say said says she should so that the their them they this to us was we were what when where which who why will with would you your'.split(' '));

/** The words that matter in a search. */
export function searchWords(query: string): string[] {
  const all = split(query);
  const main = all.filter((word) => !SMALL.has(word));
  return main.length ? main : all;
}

/** The best way any found word relates to a typed one. */
const best = ({ found }: { found: string[] }, word: string) => {
  const all = found.map((each) => compare(each, word));
  return all.includes('same') ? 'same' : all.find(Boolean);
};

/** The found words worth highlighting: the typed ones, or longer ones while those are missing. */
export function realWords(found: string[], typed: string[]): string[] {
  const needed = typed.map((word) => ({ word, how: best({ found }, word) }));
  return found.filter((each) => needed.some(({ word, how }) => how && compare(each, word) === how));
}

/** Keep the pages that really have every word. People whose last name was typed come first, then pages with the typed words themselves. */
export function realResults<T extends { found: string[]; title?: string }>(pages: T[], typed: string[]): T[] {
  const needed = typed.map((word) => ({ word, how: pages.some((page) => best(page, word) === 'same') ? 'same' : 'longer' }));
  const named = ({ title = '' }: T) => Number(split(title).at(-1) === typed.at(-1));
  const exact = ({ found }: T) => typed.filter((word) => found.some((each) => split(each).includes(word))).length;
  return pages.filter((page) => needed.every(({ word, how }) => best(page, word) === how)).sort((a, b) => named(b) - named(a) || exact(b) - exact(a));
}
