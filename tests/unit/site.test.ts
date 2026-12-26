import { expect, test } from 'vitest';
import type { Story } from '../../src/lib/schema.ts';
import { activeTopics, firstSentences, formatDate, href, isStale, moreStories, previewSide, showKey } from '../../src/lib/site.ts';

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

test('more stories start with the same topic, then the newest, and leave out the current one', () => {
  const story = (id: string, topic: string, eventDate: string) => ({ id, topic, eventDate }) as Story;
  const current = story('now', 'World', '2026-12-10');
  const all = [story('old-world', 'World', '2026-01-01'), story('new', 'AI', '2026-12-20'), current, story('newer', 'Economy', '2026-12-22'), story('last', 'AI', '2025-01-01')];
  expect(moreStories(current, all, 3).map((s) => s.id)).toEqual(['old-world', 'newer', 'new']);
});

test('short cards take turns showing each side, unless the record leans one way', () => {
  const story = (replies: number[], oneSidedNote?: string) =>
    ({ oneSidedNote, groups: replies.map((n) => ({ replies: Array(n).fill({}) })) }) as unknown as Story;
  expect([0, 1, 2].map((i) => previewSide(story([3, 3, 1]), i))).toEqual([0, 1, 0]);
  expect(previewSide(story([4]), 1)).toBe(0);
  // Showing only the less common view would mislead, so a leaning story shows the fuller side.
  expect([0, 1].map((i) => previewSide(story([2, 4], 'The record leans.'), i))).toEqual([1, 1]);
});
