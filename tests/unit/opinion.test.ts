import { describe, expect, test } from 'vitest';
import { agrees, answerFor, answersTo, askOrder, bestMatches, matchVoices, shares, type Match, type StoryVoices } from '../../src/lib/opinion.ts';
import { ago, listNames, shortName } from '../../src/lib/site.ts';
import { buildThread, type Comment } from '../../src/lib/thread.ts';

describe('percentages', () => {
  test('always add up to 100, and an empty vote is all zeros', () => {
    expect(shares({ side1: 1, side2: 1, both: 1 })).toEqual([34, 33, 33]);
    expect(shares({ side1: 2, side2: 1, both: 0 })).toEqual([67, 33, 0]);
    expect(shares({ side1: 0, side2: 0, both: 0 })).toEqual([0, 0, 0]);
    for (let a = 0; a < 9; a++) for (let b = 0; b < 9; b++) for (let c = 1; c < 9; c++) {
      expect(shares({ side1: a, side2: b, both: c }).reduce((x, y) => x + y)).toBe(100);
    }
  });
});

test('stories with quotes on both sides are asked about first, so a vote either way lights up a face', () => {
  const story = (id: string, sides: number) => ({ id, groups: Array.from({ length: sides }, () => ({})) });
  expect(askOrder([story('one-sided', 1), story('new', 2), story('old', 3)]).map(({ id }) => id)).toEqual(['new', 'old', 'one-sided']);
});

describe('the quotes that answer a vote', () => {
  const group = (heading: string, ...quotes: string[]) => ({ heading, replies: quotes.map((quote) => ({ quote })) });
  const two = [group('Power is safe', 'a1', 'a2'), group('Power corrupts', 'b1')];
  test('one that agrees, then one from the other side', () => {
    expect(answersTo(1, two)).toEqual([{ label: 'Matches your vote', side: 1, quote: 'a1' }, { label: 'The other side', side: 2, quote: 'b1' }]);
    expect(answersTo(2, [...two, group('It depends', 'c1')])).toEqual([{ label: 'Matches your vote', side: 2, quote: 'b1' }, { label: 'The other side', side: 1, quote: 'a1' }]);
  });
  test('"both have a point" gets one that weighs both, or one from each side under its own name', () => {
    expect(answersTo(3, [...two, group('It depends', 'c1')])).toEqual([{ label: 'Matches your vote', side: 3, quote: 'c1' }]);
    expect(answersTo(3, two)).toEqual([{ label: 'Power is safe', side: 1, quote: 'a1' }, { label: 'Power corrupts', side: 2, quote: 'b1' }]);
  });
  test('a side nobody spoke for has no quote', () => {
    expect(answersTo(2, two.slice(0, 1))).toEqual([{ label: 'Matches your vote', side: 2, quote: undefined }, { label: 'The other side', side: 1, quote: 'a1' }]);
  });
});

describe('whose quotes match a reader', () => {
  const stories: StoryVoices[] = [
    { id: 'war', placed: [['madison', 1, 'm1'], ['lincoln', 1, 'l1'], ['lincoln', 2, 'l2'], ['fdr', 2, 'f1']] },
    { id: 'debt', placed: [['madison', 1, 'm2'], ['jefferson', 2, 'j1']] },
    { id: 'speech', placed: [['madison', 2, 'm1'], ['jefferson', 3, 'j2']] },
  ];
  const score = ({ person, matching, others }: Match) => [person, matching.length, others.length];
  test('sorts every quote in the stories the reader voted on, and nothing else', () => {
    expect(matchVoices(stories, { war: 1 })).toEqual([
      { person: 'madison', matching: ['war/m1'], others: [] },
      { person: 'lincoln', matching: ['war/l1'], others: ['war/l2'] },
      { person: 'fdr', matching: [], others: ['war/f1'] },
    ]);
    expect(matchVoices(stories, { gone: 1 })).toEqual([]);
  });
  test('a quote used in two stories is judged in each one', () => {
    expect(matchVoices(stories, { war: 1, speech: 3 })[0]).toEqual({ person: 'jefferson', matching: ['speech/j2'], others: [] });
    expect(matchVoices(stories, { war: 1, speech: 3 }).find(({ person }) => person === 'madison')).toEqual({ person: 'madison', matching: ['war/m1'], others: ['speech/m1'] });
  });
  test('someone quoted on both sides never counts as a full match', () => {
    const lincoln = (side: 1 | 2) => matchVoices(stories, { war: side }).find(({ person }) => person === 'lincoln')!;
    expect(score(lincoln(1))).toEqual(score(lincoln(2)));
  });
  test('more agreement beats one lucky quote', () => {
    const many = Array.from({ length: 6 }, (_, i): StoryVoices => ({ id: `s${i}`, placed: [['steady', i ? 1 : 2, 'q']] }));
    many[1]!.placed.push(['lucky', 1, 'q']);
    const picks = Object.fromEntries(many.map(({ id }) => [id, 1 as const]));
    many[0]!.placed.push(['other', 1, 'q']);
    expect(score(matchVoices(many, picks)[0]!)).toEqual(['steady', 5, 1]);
  });
  test('the middle counts only where somebody is quoted there', () => {
    expect(matchVoices(stories, { war: 3 })).toEqual([]);
    expect(score(matchVoices(stories, { speech: 3 })[0]!)).toEqual(['jefferson', 1, 0]);
  });
  test('people who are level share first place, and nobody wins without agreeing', () => {
    const match = (person: string, matching: number, others: number): Match => ({ person, matching: Array(matching).fill('q'), others: Array(others).fill('q') });
    expect(bestMatches([match('a', 2, 1), match('b', 2, 1), match('c', 1, 2)]).map(({ person }) => person)).toEqual(['a', 'b']);
    expect(bestMatches([match('a', 0, 1)])).toEqual([]);
    expect(bestMatches([])).toEqual([]);
  });
});

describe('the answer at the top of "Your matches"', () => {
  test('counts down to the first match', () => {
    expect(answerFor(0, [])).toBe('Vote on 3 stories to see whose quotes match your views.');
    expect(answerFor(2, [])).toBe('Vote on 1 more story to see whose quotes match your views.');
  });
  test('a face lights up when more quotes agree than not', () => {
    const match = (matching: number, others: number) => ({ person: 'a', matching: Array(matching).fill('s/q'), others: Array(others).fill('s/q') });
    expect([match(1, 0), match(2, 1), match(1, 1), match(0, 1), match(2, 3)].map(agrees)).toEqual([true, true, false, false, false]);
  });
  test('names everyone who is level, unless that is a crowd', () => {
    expect(answerFor(3, ['James Madison'])).toBe('After 3 votes, your best match is James Madison.');
    expect(answerFor(4, ['A', 'B', 'C', 'D'])).toBe('After 4 votes, your best matches are A, B, C and D.');
    expect(answerFor(3, ['A', 'B', 'C', 'D', 'E', 'F'])).toBe('6 people are tied for your best match. Vote on more stories to narrow it down.');
    expect(answerFor(3, [])).toBe('No quotes here match your votes yet. Vote on more stories.');
  });
});

describe('the order of a thread', () => {
  const row = (id: number, extra: Partial<Comment> = {}): Comment => ({ id, parent: null, depth: 0, quote: null, name: 'Ben', body: 'x', posted: '', status: 'shown', mine: false, likes: 0, liked: false, minds: 0, credited: false, ...extra });
  const ids = (rows: Comment[], order: 'top' | 'new' = 'top') => buildThread(rows, order).map(({ id }) => id);

  test('likes, replies and changed minds all lift a comment', () => {
    expect(ids([row(1, { likes: 2 }), row(2), row(3, { likes: 5 })])).toEqual([3, 1, 2]);
    // Three replies beat two likes, and one changed mind is worth three.
    expect(ids([row(1, { likes: 2 }), row(2), row(3, { parent: 2 }), row(4, { parent: 3 }), row(5, { parent: 2 })])).toEqual([2, 1]);
    expect(ids([row(1, { likes: 2 }), row(2, { minds: 1 })])).toEqual([2, 1]);
  });
  test('when two are level the newer goes first, and "new" ignores likes', () => {
    expect(ids([row(1), row(2)])).toEqual([2, 1]);
    expect(ids([row(1, { likes: 9 }), row(2)], 'new')).toEqual([2, 1]);
  });
  test('replies are sorted the same way, at every level', () => {
    const [top] = buildThread([row(1), row(2, { parent: 1 }), row(3, { parent: 1, likes: 1 }), row(4, { parent: 2 }), row(5, { parent: 2, likes: 3 })], 'top');
    expect(top!.replies.map(({ id }) => id)).toEqual([2, 3]);
    expect(top!.replies[0]!.replies.map(({ id }) => id)).toEqual([5, 4]);
  });
  test('an empty place gives no weight, and a reply whose parent is missing still shows', () => {
    expect(ids([row(1), row(2, { parent: 1, body: null, status: 'removed' }), row(3)])).toEqual([3, 1]);
    expect(ids([row(5, { parent: 4 })])).toEqual([5]);
  });
});

test('names and times read naturally', () => {
  expect(listNames(['Madison'])).toBe('Madison');
  expect(listNames(['Madison', 'Adams', 'Grant'])).toBe('Madison, Adams and Grant');
  expect([shortName('James Madison'), shortName('Franklin D. Roosevelt')]).toEqual(['Madison', 'Franklin D. Roosevelt']);
  const now = new Date('2026-12-26T12:00:00Z');
  expect(['2026-12-26T12:00:30Z', '2026-12-26T11:59:00Z', '2026-12-26T09:00:00Z', '2026-12-24T12:00:00Z', '2026-12-01T12:00:00Z'].map((at) => ago(at, now)))
    .toEqual(['just now', '1 minute ago', '3 hours ago', '2 days ago', 'December 1, 2026']);
});
