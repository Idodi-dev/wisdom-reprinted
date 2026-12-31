import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { loadLibrary } from '../../src/lib/library.ts';
import type { Library } from '../../src/lib/schema.ts';
import { validate } from '../../src/lib/validate.ts';
import { goodLibrary, TODAY } from './fixture.ts';

const words = (n: number) => Array.from({ length: n }, () => 'word').join(' ');
const story = (l: Library) => l.stories.get('story')!;
const quote = (l: Library, id: string) => l.quotes.get(id)!;
const voice = (l: Library) => l.people.get('modern-voice')!;
const problemsAfter = (change: (l: Library) => void) => {
  const lib = goodLibrary();
  change(lib);
  return validate(lib, TODAY);
};

test('a good library has no problems', () => {
  expect(validate(goodLibrary(), TODAY)).toEqual([]);
});

describe('errors', () => {
  test.each<[string, string, (l: Library) => void]>([
    ['missing-ref', 'story names an unknown quote', (l) => (story(l).groups[0]!.replies[0]!.quote = 'nope')],
    ['missing-ref', 'quote names an unknown person', (l) => (quote(l, 'one').person = 'nope')],
    ['missing-ref', 'quote names an unknown document', (l) => (quote(l, 'one').document = 'nope')],
    ['missing-ref', 'document names an unknown author', (l) => (l.documents.get('paper')!.author = 'nope')],
    ['no-match', 'key is not in the document', (l) => (quote(l, 'two').key = 'the second key lie')],
    ['no-match', 'passage is not in the document', (l) => (quote(l, 'one').passage = 'Then, the first key line stood.')],
    ['no-match', 'key is not in the passage', (l) => (quote(l, 'one').key = 'the second key line')],
    ['passage-length', 'passage is over 330 words', (l) => {
      quote(l, 'two').passage = `Then came the second key line. ${words(326)}`;
    }],
    ['no-text', 'public-domain document has no text', (l) => delete l.documents.get('paper')!.text],
    ['copyright', 'copyrighted quote has a passage', (l) => (quote(l, 'four').passage = 'a modern line')],
    ['copyright', 'copyrighted document has saved text', (l) => (l.documents.get('speech')!.text = 'a modern line')],
    ['copyright', 'copyrighted key is over 60 words', (l) => (quote(l, 'four').key = words(61))],
    ['copyright', 'copyrighted quote was never checked', (l) => delete quote(l, 'four').check],
    ['proof', 'quoting without the original author', (l) => delete quote(l, 'three').originalAuthor],
    ['voice', 'wider voice has no poll', (l) => delete voice(l).poll],
    ['voice', 'known by under 60%', (l) => Object.assign(voice(l).poll!, { known: 59, positive: 59 })],
    ['voice', 'under 60% of those who know them are positive', (l) => Object.assign(voice(l).poll!, { known: 61, positive: 36 })],
    ['voice', 'died under 50 years ago', (l) => (voice(l).died = 1977)],
    ['voice', 'marked essential but is not one of the six', (l) => (voice(l).core = true)],
    ['news-source', 'one news source only', (l) => (story(l).sources[0]!.kind = 'news')],
    ['news-source', 'two news sources on one website', (l) => {
      story(l).sources = [
        { name: 'A', url: 'https://www.news.example/1', kind: 'news' },
        { name: 'A', url: 'https://news.example/2', kind: 'news' },
      ];
    }],
    ['balance', 'one group and no note', (l) => (story(l).groups[0]!.replies.push(...story(l).groups.pop()!.replies))],
    ['few-replies', 'one reply', (l) => {
      story(l).groups = [{ heading: 'Only', replies: [{ quote: 'one', link: 'A link.' }] }];
      story(l).oneSidedNote = 'We found no opposing voice.';
    }],
    ['question', 'headline is not a question', (l) => (story(l).question = 'They should decide.')],
    ['card', 'card sentence is over 25 words', (l) => (story(l).card = `${words(26)}.`)],
    ['card', 'card has two sentences', (l) => (story(l).card = 'A court ruled. The case goes on.')],
    ['card', 'card is not a full sentence', (l) => (story(l).card = 'A court ruling')],
    ['card', 'card repeats the date beside it', (l) => (story(l).card = 'A court ruled on December 1 that it decides.')],
    ['first-quote', 'the first quote of a side is too long to show whole', (l) => (quote(l, 'three').key = `the second key line. ${words(37)}`)],
    ['summary-length', 'summary is under 60 words', (l) => (story(l).summary = words(59))],
    ['summary-length', 'summary is over 120 words', (l) => (story(l).summary = words(121))],
    ['background-length', 'background is under 150 words', (l) => (story(l).background = [{ heading: 'H', text: words(149) }])],
    ['background-length', 'background is over 450 words', (l) => (story(l).background = [{ heading: 'H', text: words(451) }])],
    ['heading-length', 'group heading is over 5 words', (l) => (story(l).groups[0]!.heading = words(6))],
    ['heading-length', 'background heading is over 5 words', (l) => (story(l).background[0]!.heading = words(6))],
    ['vote', 'a choice is over 5 words', (l) => (story(l).vote[0] = words(6))],
    ['vote', 'both choices are the same', (l) => (story(l).vote = ['Require a vote', 'require a vote'])],
    ['vote', 'a choice repeats the name over the quotes', (l) => (story(l).vote[0] = 'One argument')],
    ['vote', 'one choice says much more than the other', (l) => (story(l).vote = ['Yes', 'No, it should never happen'])],
    ['speaker', 'quote is credited to someone who did not write the document', (l) => (quote(l, 'one').person = 'james-madison')],
    ['note-length', 'context note is over 60 words', (l) => (quote(l, 'one').then = words(61))],
    ['note-length', 'link note is over 60 words', (l) => (story(l).groups[0]!.replies[0]!.link = words(61))],
    ['dates', 'impossible date', (l) => (story(l).eventDate = '2026-02-30')],
    ['dates', 'checked before it happened', (l) => (story(l).checkedOn = '2026-11-30')],
    ['dates', 'checked in the future', (l) => (story(l).checkedOn = '2027-01-10')],
    ['duplicate', 'same quote twice in one story', (l) => (story(l).groups[1]!.replies[0]!.quote = 'one')],
  ])('%s: %s', (rule, _name, change) => {
    const errors = problemsAfter(change).filter((p) => p.level === 'error');
    expect(errors.map((p) => p.rule)).toEqual([rule]);
  });
});

describe('warnings', () => {
  test('fewer than four replies', () => {
    const found = problemsAfter((l) => story(l).groups[1]!.replies.pop());
    expect(found).toMatchObject([{ level: 'warning', rule: 'reply-count' }]);
  });
  test('no essential founder', () => {
    const found = problemsAfter((l) => {
      for (const q of l.quotes.values()) q.person = 'modern-voice';
      for (const d of l.documents.values()) d.author = 'modern-voice';
    });
    expect(found).toMatchObject([{ level: 'warning', rule: 'no-founder' }]);
  });
});

describe('exact edges are allowed', () => {
  test.each<[string, (l: Library) => void]>([
    ['known 60, positive 36', (l) => Object.assign(voice(l).poll!, { known: 60, positive: 36 })],
    ['died exactly 50 years ago', (l) => (voice(l).died = 1976)],
    ['25-word card', (l) => (story(l).card = `The U.S. ${words(23)}.`)],
    ['40-word first quote, and a longer second one', (l) => {
      quote(l, 'three').key = `the second key line. ${words(36)}`;
      quote(l, 'two').key = `the second key line. ${words(60)}`;
    }],
    ['60-word summary', (l) => (story(l).summary = words(60))],
    ['120-word summary', (l) => (story(l).summary = words(120))],
    ['150-word background', (l) => (story(l).background = [{ heading: 'H', text: words(150) }])],
    ['450-word background', (l) => (story(l).background = [{ heading: 'H', text: words(450) }])],
    ['two news sites instead of an official source', (l) => {
      story(l).sources = [
        { name: 'A', url: 'https://a.example/1', kind: 'news' },
        { name: 'B', url: 'https://b.example/1', kind: 'news' },
      ];
    }],
    ['one group with a stated exception', (l) => {
      const last = story(l).groups.pop()!;
      story(l).groups[0]!.replies.push(...last.replies);
      story(l).oneSidedNote = 'We found no opposing voice.';
    }],
  ])('%s', (_name, change) => {
    expect(problemsAfter(change)).toEqual([]);
  });
});

describe('loading files', () => {
  const folder = (person: string) => {
    const dir = mkdtempSync(join(tmpdir(), 'wisdom-'));
    for (const name of ['stories', 'quotes', 'people', 'documents/text']) mkdirSync(join(dir, name), { recursive: true });
    writeFileSync(join(dir, 'people/abigail.yaml'), person);
    writeFileSync(join(dir, 'documents/letter.yaml'), [
      'title: A Letter', 'author: abigail', 'date: 1776', 'year: 1776', 'rights: public-domain',
      'archiveName: Archive', 'archiveUrl: https://archive.example/',
    ].join('\n').replace('date: 1776', 'date: "1776"'));
    writeFileSync(join(dir, 'documents/text/letter.txt'), 'Remember the ladies.\n');
    return dir;
  };
  test('uses file names as ids and attaches document text', () => {
    const lib = loadLibrary(folder('name: Abigail\nborn: 1744\ndied: 1818\nbio: A writer.'));
    expect(lib.people.get('abigail')).toMatchObject({ id: 'abigail', core: false });
    expect(lib.documents.get('letter')!.text).toBe('Remember the ladies.');
  });
  test('names the file and field when something is wrong', () => {
    expect(() => loadLibrary(folder('name: Abigail\nborn: soon\ndied: 1818\nbio: A writer.'))).toThrow(/abigail\.yaml.*born/s);
    expect(() => loadLibrary(folder('name: Abigail\nborn: 1744\ndied: 1818\nbio: A writer.\nboi: typo'))).toThrow(/abigail\.yaml.*boi/s);
  });
  test('a misattributed quote needs a source for its finding', () => {
    const dir = folder('name: Abigail\nborn: 1744\ndied: 1818\nbio: A writer.');
    expect(loadLibrary(dir).misattributed).toEqual([]);
    const entry = '- quote: A fine line.\n  creditedTo: Abigail\n  finding: No evidence found.\n  sourceName: Archive\n';
    writeFileSync(join(dir, 'misattributed.yaml'), `${entry}  sourceUrl: https://archive.example/\n`);
    expect(loadLibrary(dir).misattributed).toMatchObject([{ creditedTo: 'Abigail' }]);
    writeFileSync(join(dir, 'misattributed.yaml'), entry);
    expect(() => loadLibrary(dir)).toThrow(/misattributed\.yaml.*sourceUrl/s);
  });
});
