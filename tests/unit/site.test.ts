import { expect, test } from 'vitest';
import { href } from '../../src/lib/site.ts';

test('href adds the base exactly once', () => {
  expect(href('/stories/a/', '/wisdom-reprinted')).toBe('/wisdom-reprinted/stories/a/');
  expect(href('stories/a/', '/wisdom-reprinted/')).toBe('/wisdom-reprinted/stories/a/');
  expect(href('/', '/wisdom-reprinted')).toBe('/wisdom-reprinted/');
});
