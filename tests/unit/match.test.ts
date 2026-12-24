import { expect, test } from 'vitest';
import { findPassage, segment, wordCount } from '../../src/lib/match.ts';

const src =
  "The accumulation of all powers,\nlegislative, executive, and judiciary, in the\nsame hands, may justly be pronounced the very definition of tyranny. Don't _yield_.";
const at = (passage: string) =>
  findPassage(src, passage)?.map((s) => src.slice(s.start, s.end)) ?? null;

test('ignores line breaks, quote style and italic marks', () => {
  expect(at('judiciary, in the same hands')).toEqual(['judiciary, in the\nsame hands']);
  expect(findPassage(src, 'Don’t yield.')).toHaveLength(1);
});

test('treats a double hyphen as a dash', () => {
  expect(findPassage('energy--that is, vigor', 'energy—that is')).toHaveLength(1);
});

test('accepts marked cuts, in order only', () => {
  expect(at('all powers, [...] in the same hands')).toEqual(['all powers,', 'in the\nsame hands']);
  expect(findPassage(src, 'in the same hands [...] all powers')).toBeNull();
});

test('rejects changed words, changed case and unmarked cuts', () => {
  expect(findPassage(src, 'the true definition of tyranny')).toBeNull();
  expect(findPassage(src, 'the very Definition of tyranny')).toBeNull();
  expect(findPassage(src, 'all powers, in the same hands')).toBeNull();
});

test('rejects empty passages and empty pieces', () => {
  expect(findPassage(src, '')).toBeNull();
  expect(findPassage(src, 'all powers, [...] ')).toBeNull();
});

test('rejects matches that start or end inside a word', () => {
  expect(findPassage(src, 'ands, may justly')).toBeNull();
  expect(findPassage(src, 'may justly be pron')).toBeNull();
});

test('keeps looking when the first match falls inside a word', () => {
  expect(findPassage('another other', 'other')).toEqual([{ start: 8, end: 13 }]);
});

test('overlapping marks keep every character once', () => {
  const parts = segment('abcdef', [
    { id: 'x', spans: [{ start: 1, end: 4 }] },
    { id: 'y', spans: [{ start: 3, end: 5 }] },
  ]);
  expect(parts).toEqual([
    { text: 'a', ids: [] },
    { text: 'bc', ids: ['x'] },
    { text: 'd', ids: ['x', 'y'] },
    { text: 'e', ids: ['y'] },
    { text: 'f', ids: [] },
  ]);
});

test('a text with no marks is one part', () => {
  expect(segment('abc', [])).toEqual([{ text: 'abc', ids: [] }]);
});

test('counts words without counting cut marks', () => {
  expect(wordCount('all powers, [...]  in\nthe same')).toBe(5);
  expect(wordCount('  ')).toBe(0);
});
