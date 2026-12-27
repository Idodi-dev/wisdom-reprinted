import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { loadLibrary } from '../../src/lib/library.ts';
import { openDatabase, type Database } from './database.ts';

let db: Database;
beforeAll(async () => { db = await openDatabase(); }, 30_000);
afterAll(() => db.close());

const vote = (user: string | null, story: string, fits: boolean | null, quote = 'a-quote') =>
  db.as(user, 'select * from cast_vote($1, $2, $3)', [story, quote, fits]);
const score = (story: string) => db.as(null, 'select * from quote_scores($1)', [story]);

describe('joining', () => {
  const join = async (name: string, isThirteen = true) => db.as(await db.signUp(), 'select join_site($1, $2)', [name, isThirteen]);

  test('a good name works, and spaces around it are ignored', async () => {
    const id = await db.signUp();
    expect(await db.as(id, 'select * from my_account()')).toEqual([]);
    await db.as(id, 'select join_site($1, true)', ['  José 76 ']);
    expect(await db.as(id, 'select * from my_account()')).toEqual([{ name: 'José 76', can_review: false, blocked: false }]);
    await expect(db.as(id, 'select join_site($1, true)', ['Another Name'])).rejects.toThrow('bad_request');
  });

  test.each(['Al', 'bad  name', '<b>x</b>', 'x'.repeat(25), '', 'new\nline', 'Тhomas'])('%j is refused', async (name) => {
    await expect(join(name)).rejects.toThrow('bad_name');
  });

  test('a name belongs to one person, whatever the capitals', async () => {
    await join('Anna');
    await expect(join('ANNA')).rejects.toThrow('name_taken');
  });

  test('nobody can use the name of a quoted person or of this site', async () => {
    for (const { name } of loadLibrary('content').people.values()) {
      // Names with a period can't be chosen at all, so the version without it is the one to protect.
      await expect(join(name.replaceAll('.', '').toLowerCase()), name).rejects.toThrow('name_taken');
    }
    await expect(join('wisdom reprinted')).rejects.toThrow('name_taken');
  });

  test('people must say they are 13 or older', async () => {
    const id = await db.signUp();
    for (const answer of [false, null]) {
      await expect(db.as(id, 'select join_site($1, $2)', ['Young Reader', answer])).rejects.toThrow('too_young');
    }
    expect(await db.as(id, 'select * from my_account()')).toEqual([]);
  });
});

describe('voting', () => {
  test('each person has one vote per quote, and can change it or take it back', async () => {
    const [first, second] = [await db.member(), await db.member()];
    expect(await vote(first, 'one-vote', true)).toEqual([{ fits: 1, total: 1 }]);
    expect(await vote(first, 'one-vote', true)).toEqual([{ fits: 1, total: 1 }]);
    expect(await vote(first, 'one-vote', false)).toEqual([{ fits: 0, total: 1 }]);
    expect(await vote(second, 'one-vote', true)).toEqual([{ fits: 1, total: 2 }]);
    expect(await score('one-vote')).toEqual([{ story: 'one-vote', quote: 'a-quote', fits: 1, total: 2 }]);
    expect(await vote(first, 'one-vote', null)).toEqual([{ fits: 1, total: 1 }]);
    expect(await vote(second, 'one-vote', null)).toEqual([{ fits: 0, total: 0 }]);
    expect(await score('one-vote')).toEqual([]);
  });

  test('the same quote in another story is a separate vote', async () => {
    const id = await db.member();
    await vote(id, 'story-a', true);
    await vote(id, 'story-b', false);
    expect(await score('story-a')).toMatchObject([{ fits: 1, total: 1 }]);
    expect(await score('story-b')).toMatchObject([{ fits: 0, total: 1 }]);
    expect((await db.as(null, 'select * from quote_scores()')).length).toBeGreaterThanOrEqual(2);
  });

  test('only members who are not blocked can vote', async () => {
    await expect(vote(null, 'who', true)).rejects.toThrow(/permission denied/);
    await expect(vote(await db.signUp(), 'who', true)).rejects.toThrow('not_member');
    const id = await db.member();
    await vote(id, 'who', true);
    await db.admin('update private.members set blocked = true where user_id = $1', [id]);
    await expect(vote(id, 'who', false)).rejects.toThrow('blocked');
    expect(await score('who')).toEqual([]);
  });

  test('made-up ids and endless votes are refused', async () => {
    const id = await db.member();
    for (const bad of ['', 'Has Capitals', '../x', 'x'.repeat(101), null]) {
      await expect(vote(id, bad as string, true), String(bad)).rejects.toThrow('bad_request');
      await expect(vote(id, 'fine', true, bad as string), String(bad)).rejects.toThrow('bad_request');
    }
    await db.admin(`insert into private.votes select $1, 'many', 'q-' || n, true from generate_series(1, 500) n`, [id]);
    await expect(vote(id, 'one-more', true)).rejects.toThrow('too_many');
    expect(await vote(id, 'many', false, 'q-1')).toEqual([{ fits: 0, total: 1 }]);
  });

  test('people see only their own votes', async () => {
    const [first, second] = [await db.member(), await db.member()];
    await vote(first, 'mine', true);
    await vote(second, 'mine', false);
    expect(await db.as(first, 'select * from my_votes($1)', ['mine'])).toEqual([{ quote: 'a-quote', fits: true }]);
  });
});

describe('leaving', () => {
  const leave = (id: string) => db.as(id, 'select delete_my_account()');
  const left = async (id: string) => (await db.admin('select from auth.users where id = $1', [id])).length === 0;

  test('deleting an account removes the person, their name and their votes', async () => {
    const id = await db.member('Leaving Soon');
    await vote(id, 'leaving', true);
    await leave(id);
    expect(await left(id)).toBe(true);
    expect(await score('leaving')).toEqual([]);
    await db.member('Leaving Soon');
    // The browser may still hold a sign-in for an hour.
    await expect(vote(id, 'leaving', true)).rejects.toThrow('not_member');
    await expect(db.as(id, 'select join_site($1, true)', ['Ghost Reader'])).rejects.toThrow('not_signed_in');
  });

  test('someone who never joined can remove their sign-in', async () => {
    const id = await db.signUp();
    await leave(id);
    expect(await left(id)).toBe(true);
  });

  test('a blocked person cannot come back by deleting and joining again', async () => {
    const id = await db.signUp('Trouble@Example.com');
    await db.as(id, 'select join_site($1, true)', ['Trouble Maker']);
    await db.admin('update private.members set blocked = true where user_id = $1', [id]);
    await leave(id);
    const again = await db.signUp('trouble@example.com');
    await expect(db.as(again, 'select join_site($1, true)', ['New Name'])).rejects.toThrow('blocked');
    expect(JSON.stringify(await db.admin('select * from private.blocked_people'))).not.toMatch(/trouble/i);
  });
});

describe('what the browser can reach', () => {
  test('no table can be read or changed directly', async () => {
    const id = await db.member();
    const tables = await db.admin<{ name: string }>(`select schemaname || '.' || tablename as name from pg_tables where schemaname in ('public', 'private')`);
    expect(tables.length).toBeGreaterThan(0);
    for (const { name } of tables) {
      expect(name).toMatch(/^private\./);
      for (const user of [null, id]) {
        await expect(db.as(user, `select * from ${name}`), name).rejects.toThrow(/permission denied/);
        await expect(db.as(user, `delete from ${name}`), name).rejects.toThrow(/permission denied/);
      }
    }
  });

  test('each action is open only to the people it is meant for', async () => {
    const actions = await db.admin(`
      select proname as name, has_function_privilege('anon', oid, 'execute') as visitors,
        has_function_privilege('authenticated', oid, 'execute') as signed_in, prosecdef as as_owner, proconfig::text as settings
      from pg_proc where pronamespace = 'public'::regnamespace order by proname`);
    const open = (name: string, visitors = false) => ({ name, visitors, signed_in: true, as_owner: true, settings: '{"search_path=\\"\\""}' });
    expect(actions).toEqual([
      open('add_comment'), open('cast_vote'), open('clear_message'), open('credit_comment'), open('delete_my_account'), open('join_site'), open('like_comment'),
      open('my_account'), open('my_record'), open('my_replies'), open('my_sides'), open('my_votes'), open('overview'), open('pick_side'), open('quote_scores', true), open('quote_talk', true),
      open('read_messages'), open('remove_my_comment'), open('report_comment'), open('review_comment'), open('review_comments'), open('review_queue'), open('send_message', true),
      open('set_switch'), open('site_needs', true), open('story_pulse', true), open('story_thread', true),
    ]);
  });
});
