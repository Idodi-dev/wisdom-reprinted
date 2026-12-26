import { expect, test } from 'vitest';
import { fitScore, needsRecheck, orderReplies, readScores, type Score } from '../../src/lib/ranking.ts';

const scores = (...rows: [string, number, number][]) =>
  new Map(rows.map(([quote, fits, total]) => [quote, { story: 's', quote, fits, total }]));
const order = (ids: string, map: Map<string, Score>) =>
  orderReplies([...ids].map((quote) => ({ quote })), map).map((reply) => reply.quote).join('');

test('a few votes do not beat many', () => {
  expect(fitScore(9, 10)).toBeCloseTo(0.596, 3);
  expect(fitScore(85, 100)).toBeCloseTo(0.767, 3);
  expect(fitScore(0, 0)).toBe(0);
});

test('quotes under 10 votes keep their place', () => {
  expect(order('abc', scores(['a', 10, 20], ['b', 9, 9], ['c', 18, 20]))).toBe('cba');
});

test('without votes, or with a tie, our order stands', () => {
  expect(order('abc', new Map())).toBe('abc');
  expect(order('abc', scores(['a', 10, 20], ['c', 10, 20]))).toBe('abc');
});

test('broken rows are dropped', () => {
  const good = { story: 's', quote: 'q', fits: 3, total: 4 };
  expect(readScores([good, { ...good, fits: 5 }, { ...good, total: '4' }, { ...good, fits: -1 }, null])).toEqual([good]);
  expect(readScores({ message: 'paused' })).toEqual([]);
});

test('poorly rated quotes are listed for a second look', () => {
  const row = (fits: number, total: number) => ({ story: 's', quote: `${fits}/${total}`, fits, total });
  expect(needsRecheck([row(3, 10), row(4, 10), row(0, 9)]).map((score) => score.quote)).toEqual(['3/10']);
});
