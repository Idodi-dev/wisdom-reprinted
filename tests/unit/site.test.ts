import { describe, expect, test } from 'vitest';
import type { Story } from '../../src/lib/schema.ts';
import { activeTopics, arrange, firstSentences, formatDate, freshness, href, isStale, moreStories, previewSides, showKey, takeTurns, when } from '../../src/lib/site.ts';

test('href adds the base exactly once', () => {
  expect(href('/stories/a/', '/wisdom-reprinted')).toBe('/wisdom-reprinted/stories/a/');
  expect(href('stories/a/', '/wisdom-reprinted/')).toBe('/wisdom-reprinted/stories/a/');
  expect(href('/', '/wisdom-reprinted')).toBe('/wisdom-reprinted/');
});

test('a developing story is stale after 14 days without a check', () => {
  expect(isStale('developing', '2026-12-01', new Date('2026-12-15'))).toBe(false);
  expect(isStale('developing', '2026-12-01', new Date('2026-12-16'))).toBe(true);
  expect(isStale('settled', '2026-01-01', new Date('2026-12-16'))).toBe(false);
});

test('dates read naturally in any time zone', () => {
  expect(formatDate('2026-06-29')).toBe('June 29, 2026');
});

describe('recent dates', () => {
  // Late in the evening, when the day is already the next one in London.
  const now = new Date(2026, 11, 30, 23, 30);
  test("are counted in the reader's own days", () => {
    expect(['2026-12-30', '2026-12-29', '2026-12-28', '2026-12-23', '2026-12-22'].map((date) => when(date, now)))
      .toEqual(['today', 'yesterday', '2 days ago', '7 days ago', 'December 22, 2026']);
    // Readers west of the news can be a day behind it.
    expect(when('2026-12-31', now)).toBe('today');
  });
  test('an update stands in for the date for a week', () => {
    expect(freshness('2026-12-17', '2026-12-30', now)).toBe('Updated today');
    expect(freshness('2026-12-04', '2026-12-23', now)).toBe('Updated 7 days ago');
    expect(freshness('2026-12-04', '2026-12-22', now)).toBe('December 4, 2026');
  });
  test('a story with no later update shows when it happened', () => {
    expect(freshness('2026-12-29', undefined, now)).toBe('Yesterday');
    expect(freshness('2026-12-28', '2026-12-28', now)).toBe('2 days ago');
  });
});

test('a key line that starts mid-sentence shows it was cut', () => {
  expect(showKey('may justly be--so')).toBe('...may justly be—so');
  expect(showKey('Energy in the _Executive_')).toBe('Energy in the Executive');
});

test('only topics with stories get a tab, in the site order', () => {
  const stories = [{ topic: 'Society' }, { topic: 'Executive Power' }, { topic: 'Society' }] as Story[];
  expect(activeTopics(stories)).toEqual([
    { name: 'Executive Power', slug: 'executive-power' },
    { name: 'Society', slug: 'society' },
  ]);
});

test('a short summary keeps whole sentences', () => {
  expect(firstSentences('One vote. Two votes. Three votes.', 2)).toBe('One vote. Two votes.');
  expect(firstSentences('It sued OpenAI, the maker of ChatGPT. Raw Story joined. The end.', 2)).toBe('It sued OpenAI, the maker of ChatGPT. Raw Story joined.');
  expect(firstSentences('The U.S. Supreme Court ruled 6-3. It cost $1.5 billion. The end.', 2)).toBe('The U.S. Supreme Court ruled 6-3. It cost $1.5 billion.');
  expect(firstSentences('Only one.', 2)).toBe('Only one.');
});

test('the newest story with a picture leads, and seven stories get a card', () => {
  const stories = Array.from({ length: 9 }, (_, i) => ({ id: `s${i}`, ...(i === 2 && { picture: {} }) })) as Story[];
  const ids = (list: Story[]) => list.map(({ id }) => id);
  const { lead, cards, older } = arrange(stories);
  expect(lead.id).toBe('s2');
  expect(ids(cards)).toEqual(['s0', 's1', 's3', 's4', 's5', 's6']);
  expect(ids(older)).toEqual(['s7', 's8']);
  // With no picture among the newest, the newest leads.
  expect(arrange(stories.slice(3)).lead.id).toBe('s3');
});

test('more stories start with the same topic, then the newest, and leave out the current one', () => {
  const story = (id: string, topic: string, eventDate: string) => ({ id, topic, eventDate }) as Story;
  const current = story('now', 'World', '2026-12-10');
  const all = [story('old-world', 'World', '2026-01-01'), story('new', 'AI', '2026-12-20'), current, story('newer', 'Economy', '2026-12-22'), story('last', 'AI', '2025-01-01')];
  expect(moreStories(current, all, 3).map((s) => s.id)).toEqual(['old-world', 'newer', 'new']);
});

test('the quotes of two sides take turns, and the longer side finishes alone', () => {
  expect(takeTurns([['a', 'b', 'c'], ['x']])).toEqual([{ side: 1, item: 'a' }, { side: 2, item: 'x' }, { side: 1, item: 'b' }, { side: 1, item: 'c' }]);
  expect(takeTurns([['a'], ['x', 'y']])).toEqual([{ side: 1, item: 'a' }, { side: 2, item: 'x' }, { side: 2, item: 'y' }]);
  expect(takeTurns([['a', 'b']])).toEqual([{ side: 1, item: 'a' }, { side: 1, item: 'b' }]);
});

test('short cards take turns showing each side, unless the record leans one way', () => {
  /** Each side is written as the people quoted on it. */
  const story = (sides: string[], oneSidedNote?: string) =>
    ({ oneSidedNote, groups: sides.map((people) => ({ replies: [...people].map((quote) => ({ quote })) })) }) as unknown as Story;
  const sides = (stories: Story[], start = 0) => previewSides(stories, start, (quote) => quote);
  expect(sides([story(['ab', 'cd', 'e']), story(['fg', 'hi']), story(['jk', 'lm'])])).toEqual([0, 1, 0]);
  expect(sides([story(['ab', 'cd']), story(['fg', 'hi'])], 1)).toEqual([1, 0]);
  expect(sides([story(['abcd'])], 1)).toEqual([0]);
  // Showing only the less common view would mislead, so a leaning story shows the fuller side.
  expect(sides([story(['ab', 'cdef'], 'The record leans.'), story(['gh', 'ijkl'], 'The record leans.')])).toEqual([1, 1]);
  // A new face beats taking turns, unless both sides have been seen.
  expect(sides([story(['ab', 'cd']), story(['fg', 'ah']), story(['ab', 'cd'])])).toEqual([0, 0, 1]);
  expect(sides([story(['a', 'b']), story(['a', 'b']), story(['a', 'b'])])).toEqual([0, 1, 0]);
});
