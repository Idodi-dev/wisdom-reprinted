import type { Library, Person, Quote } from '../../src/lib/schema.ts';

export const TODAY = new Date('2026-12-24T12:00:00Z');

const byId = <T extends { id: string }>(items: T[]) => new Map(items.map((item) => [item.id, item]));
const words = (n: number) => Array.from({ length: n }, () => 'word').join(' ');

const TEXT = `Before that, the first key line stood alone. Then came the second key line. ${words(400)} end.`;

const person = (id: string, core: boolean, extra: Partial<Person> = {}): Person => ({
  id, name: id, born: 1750, died: 1830, core, bio: 'A short biography.', ...extra,
});
const quote = (id: string, by: string, extra: Partial<Quote> = {}): Quote => ({
  id, person: by, document: 'paper', key: 'the first key line', then: 'Some context.', proof: 'own', ...extra,
});

/** One story that breaks no rule. Each call returns a fresh copy, so tests can break it freely. */
export function goodLibrary(): Library {
  return {
    misattributed: [],
    people: byId([
      person('alexander-hamilton', true),
      person('james-madison', true),
      person('modern-voice', false, {
        born: 1900,
        died: 1968,
        poll: { source: 'Poll', url: 'https://poll.example/', date: '2026-07-01', known: 90, positive: 70 },
      }),
    ]),
    documents: byId([
      {
        id: 'paper', title: 'A Paper', author: 'alexander-hamilton', date: 'March 1788', year: 1788,
        rights: 'public-domain', archiveName: 'Archive', archiveUrl: 'https://archive.example/paper',
        text: TEXT,
      },
      {
        id: 'letter', title: 'A Letter', author: 'james-madison', date: 'April 1788', year: 1788,
        rights: 'public-domain', archiveName: 'Archive', archiveUrl: 'https://archive.example/letter', text: TEXT,
      },
      {
        id: 'speech', title: 'A Speech', author: 'modern-voice', date: 'May 1963', year: 1963,
        rights: 'copyrighted', archiveName: 'Estate', archiveUrl: 'https://estate.example/speech',
      },
    ]),
    quotes: byId([
      quote('one', 'alexander-hamilton', { passage: 'Before that, the first key line stood alone.' }),
      quote('two', 'james-madison', { document: 'letter', key: 'the second key line' }),
      quote('three', 'alexander-hamilton', { proof: 'quoting', originalAuthor: 'Someone Else' }),
      quote('four', 'modern-voice', {
        document: 'speech',
        key: 'a modern line',
        check: { url: 'https://estate.example/speech', by: 'A person', on: '2026-12-20' },
      }),
    ]),
    stories: byId([
      {
        id: 'story', topic: 'World', question: 'Who should decide?', card: 'A court ruled that Congress decides.', vote: ['Require a vote', "Don't require a vote"], eventDate: '2026-12-01',
        checkedOn: '2026-12-20', status: 'settled', summary: words(80),
        background: [{ heading: 'What happened', text: words(100) }, { heading: 'What changes', text: words(100) }],
        sources: [{ name: 'The Court', url: 'https://court.example/opinion', kind: 'official' }],
        groups: [
          { heading: 'One argument', replies: [{ quote: 'one', link: 'A link.' }, { quote: 'two', link: 'A link.' }] },
          { heading: 'Another argument', replies: [{ quote: 'three', link: 'A link.' }, { quote: 'four', link: 'A link.' }] },
        ],
        updates: [],
      },
    ]),
  };
}
