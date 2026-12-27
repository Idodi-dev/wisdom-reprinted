import { describe, expect, test } from 'vitest';
import { look, summarize } from '../../src/lib/monitor.ts';

/** A pretend internet: the site's front page, and the answers of the service. */
const world = (answers: { page?: string | number; story_pulse?: unknown; site_needs?: unknown }) => {
  const asked: string[] = [];
  const get = (async (address: string | URL) => {
    const name = String(address).split('/').at(-1) || 'page';
    asked.push(name);
    const answer = answers[name as keyof typeof answers];
    if (answer === undefined) throw new TypeError('fetch failed');
    return typeof answer === 'number' ? new Response('', { status: answer }) : new Response(typeof answer === 'string' ? answer : JSON.stringify(answer));
  }) as typeof fetch;
  return { asked, place: { site: 'https://site.example/', url: 'https://service.example', key: 'key', get, pause: 0 } };
};

describe('watching the site', () => {
  test('nothing is wrong when everything answers', async () => {
    const { place } = world({ page: '<h1>Wisdom Reprinted</h1>', story_pulse: [], site_needs: [] });
    for (const check of ['site', 'service', 'needs'] as const) expect(await look(check, place, true), check).toEqual([]);
  });

  test('a page that is down or is not ours is noticed, after three tries', async () => {
    for (const page of [undefined, 404, 503, '<h1>Domain for sale</h1>']) {
      const { place, asked } = world({ page });
      expect(await look('site', place, false)).toEqual(['The site is down.']);
      expect(asked).toHaveLength(3);
    }
  });

  test('one bad answer is not an alarm', async () => {
    const { place } = world({ page: 'Wisdom Reprinted' });
    let first = true;
    const get = (async (...args: Parameters<typeof fetch>) => { if (first) { first = false; throw new TypeError('fetch failed'); } return place.get(...args); }) as typeof fetch;
    expect(await look('site', { ...place, get }, false)).toEqual([]);
  });

  test('a paused or broken service is noticed', async () => {
    for (const story_pulse of [undefined, 540, '<h1>Paused</h1>', { message: 'no' }]) {
      expect(await look('service', world({ story_pulse }).place, false)).toEqual(['Votes and comments are not working.']);
    }
  });

  test('urgent needs are told every hour, the rest once a day', async () => {
    const { place } = world({ site_needs: ['waiting', 'reports', 'switched_off', '::set-output name=x::hacked'] });
    expect(await look('needs', place, false)).toEqual(['At least 5 reported comments need you.']);
    expect(await look('needs', place, true)).toEqual(['Something has waited for you for more than a day.', 'At least 5 reported comments need you.', 'Something is still switched off in the control panel.']);
  });

  test('the needs are understood however the service wraps them', async () => {
    for (const site_needs of [['reports'], [{ site_needs: 'reports' }]]) {
      expect(await look('needs', world({ site_needs }).place, false)).toEqual(['At least 5 reported comments need you.']);
    }
    expect(await look('needs', world({ site_needs: [null, 5, {}] }).place, true)).toEqual([]);
  });

  test('if the needs cannot be read, the other check says why, unless only this one is missing', async () => {
    expect(await look('needs', world({}).place, true)).toEqual([]);
    expect(await look('needs', world({ site_needs: 503 }).place, true)).toEqual([]);
    expect(await look('needs', world({ site_needs: 404 }).place, false)).toEqual(['This check is not set up. Run 0004_running_the_site.sql in Supabase.']);
  });
});

test('the daily summary says what happened and what to look at', () => {
  const story = (id: string, status: 'developing' | 'settled', checkedOn: string) => ({ id, question: `Question ${id}?`, status, checkedOn });
  const text = summarize({
    problems: ['Something has waited for you for more than a day.'],
    pulses: [{ story: 'a', side1: 4, side2: 5, both: 1, comments: 3 }, { story: 'b', side1: 1, side2: 0, both: 0, comments: 0 }],
    scores: [{ story: 'a', quote: 'weak', fits: 2, total: 12 }, { story: 'a', quote: 'good', fits: 11, total: 12 }],
    stories: [story('a', 'developing', '2026-12-20'), story('b', 'settled', '2026-11-01'), story('c', 'developing', '2026-12-25')],
    now: new Date('2026-12-26T12:00:00Z'),
  });
  expect(text).toContain('Needs you: Something has waited for you for more than a day.');
  expect(text).toContain('11 story votes and 3 comments so far.');
  expect(text).toContain('Most talked about: Question a? (10 votes, 3 comments)');
  expect(text).toContain("Check this quote again: weak in a. Only 2 of 12 readers say it's relevant.");
  expect(text).not.toContain('good');
  // Only stories that are still moving are checked again, the oldest first.
  expect(text.indexOf('a, last checked 6 days ago')).toBeLessThan(text.indexOf('c, last checked 1 day ago'));
  expect(text).not.toContain('b, last checked');
});
