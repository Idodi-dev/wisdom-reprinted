import { existsSync, statSync } from 'node:fs';
import { expect, test } from 'vitest';
import { loadLibrary } from '../../src/lib/library.ts';

const { stories, people } = loadLibrary('content');
const pictures = ['placeholder', ...[...stories.values()].filter(({ picture }) => picture).map(({ id }) => id)].flatMap((id) => [`pictures/${id}`, `pictures/${id}-small`]);
const portraits = [...people.values()].filter(({ portrait }) => portrait).map(({ id }) => `portraits/${id}`);

test.each([...pictures, ...portraits])('%s has a lighter copy (if not, run: npm run pictures)', (name) => {
  expect(existsSync(`public/${name}.jpg`), 'the picture itself').toBe(true);
  expect(existsSync(`public/${name}.avif`), 'its lighter copy').toBe(true);
  expect(statSync(`public/${name}.avif`).size).toBeLessThan(statSync(`public/${name}.jpg`).size);
});
