import { describe, expect, test } from 'vitest';
import { answerFor, bestMatches, matchVoices, shares, type StoryVoices } from '../../src/lib/opinion.ts';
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

describe('who a reader sides with', () => {
  const stories: StoryVoices[] = [
    { id: 'war', placed: [['madison', 1], ['lincoln', 1], ['lincoln', 2], ['fdr', 2]] },
    { id: 'debt', placed: [['madison', 1], ['jefferson', 2]] },
    { id: 'speech', placed: [['madison', 2], ['jefferson', 3]] },
  ];
  test('counts each quote in the stories the reader voted on, and nothing else', () => {
    expect(matchVoices(stories, { war: 1 })).toEqual([
      { person: 'madison', agree: 1, total: 1 }, { person: 'lincoln', agree: 1, total: 2 }, { person: 'fdr', agree: 0, total: 1 },
    ]);
    expect(matchVoices(stories, { gone: 1 })).toEqual([]);
  });
  test('someone quoted on both sides never counts as a full match', () => {
    const lincoln = (side: 1 | 2) => matchVoices(stories, { war: side }).find(({ person }) => person === 'lincoln');
    expect(lincoln(1)).toEqual(lincoln(2));
  });
  test('more agreement beats one lucky quote', () => {
    const many = Array.from({ length: 6 }, (_, i): StoryVoices => ({ id: `s${i}`, placed: [['steady', i ? 1 : 2]] }));
    many[1]!.placed.push(['lucky', 1]);
    const picks = Object.fromEntries(many.map(({ id }) => [id, 1 as const]));
    many[0]!.placed.push(['other', 1]);
    expect(matchVoices(many, picks)[0]).toEqual({ person: 'steady', agree: 5, total: 6 });
  });
  test('the middle counts only where somebody is quoted there', () => {
    expect(matchVoices(stories, { war: 3 })).toEqual([]);
    expect(matchVoices(stories, { speech: 3 })[0]).toEqual({ person: 'jefferson', agree: 1, total: 1 });
  });
  test('people who are level share first place, and nobody wins without agreeing', () => {
    expect(bestMatches([{ person: 'a', agree: 2, total: 3 }, { person: 'b', agree: 2, total: 3 }, { person: 'c', agree: 1, total: 3 }]).map(({ person }) => person)).toEqual(['a', 'b']);
    expect(bestMatches([{ person: 'a', agree: 0, total: 1 }])).toEqual([]);
    expect(bestMatches([])).toEqual([]);
  });
});

describe('the answer to "who do you side with?"', () => {
  test('counts down to the first match', () => {
    expect(answerFor(0, [])).toBe('Vote on 3 stories below to see whose words back you up.');
    expect(answerFor(2, [])).toBe('Vote on 1 more story below to see whose words back you up.');
  });
  test('names everyone who is level, unless that is a crowd', () => {
    expect(answerFor(3, ['James Madison'])).toBe('After 3 votes, you side most with James Madison.');
    expect(answerFor(4, ['A', 'B', 'C', 'D'])).toBe('After 4 votes, you side most with A, B, C and D.');
    expect(answerFor(3, ['A', 'B', 'C', 'D', 'E', 'F'])).toBe('6 people are level so far. Vote on more stories to tell them apart.');
    expect(answerFor(3, [])).toBe('None of the quotes here are on your side so far. Vote on more stories.');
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
