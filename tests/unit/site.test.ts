import { expect, test } from 'vitest';
import type { Story } from '../../src/lib/schema.ts';
import { activeTopics, formatDate, href, isStale, showKey } from '../../src/lib/site.ts';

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
