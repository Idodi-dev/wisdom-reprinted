import { beforeEach, afterEach, describe, expect, test } from 'vitest';
import { openDatabase, type Database } from './database.ts';

const STORY = 'who-decides-war';
let db: Database;
let owner: string;
beforeEach(async () => {
  db = await openDatabase();
  owner = await db.member('The Owner');
  await db.admin('update private.members set can_review = true where user_id = $1', [owner]);
});
afterEach(() => db.close());

/** A member whose comments appear right away. */
async function trusted(name?: string) {
  const id = await db.member(name);
  await db.admin('update private.members set approved = true where user_id = $1', [id]);
  return id;
}
const pick = (user: string | null, side: number | null, story = STORY) => db.as(user, 'select * from pick_side($1, $2)', [story, side]);
const pulse = (user: string | null = null) => db.as(user, 'select * from story_pulse()');
const thread = (user: string | null = null, story = STORY) => db.as(user, 'select * from story_thread($1)', [story]);
const say = async (user: string, body: string, parent: number | null = null, quote: string | null = null, story = STORY) => {
  await db.as(user, 'select add_comment($1, $2, $3, $4)', [story, quote, parent, body]);
  return Number((await db.admin('select max(id) as id from private.comments'))[0].id);
};
const like = async (user: string | null, id: number, on = true) => (await db.as(user, 'select like_comment($1, $2) as likes', [id, on]))[0].likes;
const credit = (user: string | null, id: number, side: number) => db.as(user, 'select credit_comment($1, $2)', [id, side]);

describe('picking a side', () => {
  test('a member can pick, change and take back a side, and everyone sees only the totals', async () => {
    const [anna, ben] = [await db.member(), await db.member()];
    expect(await pick(anna, 1)).toEqual([{ side1: 1, side2: 0, both: 0 }]);
    expect(await pick(ben, 3)).toEqual([{ side1: 1, side2: 0, both: 1 }]);
    expect(await pick(anna, 2)).toEqual([{ side1: 0, side2: 1, both: 1 }]);
    expect(await pulse()).toMatchObject([{ story: STORY, side1: 0, side2: 1, both: 1, comments: 0 }]);
    expect(await pick(anna, null)).toEqual([{ side1: 0, side2: 0, both: 1 }]);
    expect(await db.as(ben, 'select * from my_sides()')).toEqual([{ story: STORY, side: 3 }]);
    expect(await db.as(anna, 'select * from my_sides()')).toEqual([]);
  });

  test('visitors, strangers and blocked members cannot pick, and nothing but a real side counts', async () => {
    await expect(pick(null, 1)).rejects.toThrow(/permission denied/);
    await expect(pick(await db.signUp(), 1)).rejects.toThrow('not_member');
    const anna = await db.member();
    for (const side of [0, 4, -1]) await expect(pick(anna, side)).rejects.toThrow('bad_request');
    await expect(pick(anna, 1, 'Not An Id')).rejects.toThrow('bad_request');
    await pick(anna, 1);
    await db.admin('update private.members set blocked = true where user_id = $1', [anna]);
    await expect(pick(anna, 2)).rejects.toThrow('blocked');
    expect(await pulse()).toEqual([]);
  });

  test('deleting an account takes its side, likes and credit with it', async () => {
    const [anna, ben] = [await trusted(), await trusted()];
    const id = await say(anna, 'A point.');
    await pick(ben, 1);
    await credit(ben, id, 2);
    await like(ben, id);
    await db.as(ben, 'select delete_my_account()');
    expect(await thread()).toMatchObject([{ likes: 0, minds: 0 }]);
    expect(await pulse()).toMatchObject([{ side1: 0, side2: 0, comments: 1 }]);
  });
});

describe('likes', () => {
  test('each member counts once, can take it back, and sees their own like', async () => {
    const [anna, ben, cleo] = [await trusted(), await db.member(), await db.member()];
    const id = await say(anna, 'A point.');
    expect(await like(ben, id)).toBe(1);
    expect(await like(ben, id)).toBe(1);
    expect(await like(cleo, id)).toBe(2);
    expect(await thread(ben)).toMatchObject([{ likes: 2, liked: true }]);
    expect(await thread()).toMatchObject([{ likes: 2, liked: false }]);
    expect(await like(ben, id, false)).toBe(1);
  });

  test('nobody can like their own comment, a hidden one or one that is gone', async () => {
    const [anna, ben, newcomer] = [await trusted(), await trusted(), await db.member()];
    const mine = await say(anna, 'Mine.');
    await expect(like(anna, mine)).rejects.toThrow('bad_request');
    const waiting = await say(newcomer, 'Waiting.');
    await expect(like(ben, waiting)).rejects.toThrow('bad_request');
    await db.as(anna, 'select remove_my_comment($1)', [mine]);
    await expect(like(ben, mine)).rejects.toThrow('bad_request');
    await expect(like(ben, 999)).rejects.toThrow('bad_request');
    await expect(like(null, mine)).rejects.toThrow(/permission denied/);
  });

  test('a blocked member stops counting', async () => {
    const [anna, ben] = [await trusted(), await db.member()];
    const id = await say(anna, 'A point.');
    await like(ben, id);
    await db.admin('update private.members set blocked = true where user_id = $1', [ben]);
    expect(await thread()).toMatchObject([{ likes: 0 }]);
  });
});

describe('changing a mind', () => {
  test('it moves the reader to the other side and credits the comment', async () => {
    const [anna, ben] = [await trusted(), await db.member()];
    const id = await say(anna, 'A strong point.');
    await pick(ben, 1);
    await credit(ben, id, 2);
    expect(await pulse()).toMatchObject([{ side1: 0, side2: 1 }]);
    expect(await thread(ben)).toMatchObject([{ minds: 1, credited: true }]);
    expect(await db.as(anna, 'select * from my_record()')).toEqual([{ comments: 1, likes: 0, minds: 1 }]);
  });

  test('it needs a side to move from, a different one to move to, and somebody else\'s comment', async () => {
    const [anna, ben] = [await trusted(), await db.member()];
    const id = await say(anna, 'A strong point.');
    await expect(credit(ben, id, 2)).rejects.toThrow('bad_request');
    await pick(ben, 1);
    await expect(credit(ben, id, 1)).rejects.toThrow('bad_request');
    await expect(credit(ben, id, 7)).rejects.toThrow('bad_request');
    await pick(anna, 1);
    await expect(credit(anna, id, 2)).rejects.toThrow('bad_request');
    await expect(credit(null, id, 2)).rejects.toThrow(/permission denied/);
  });

  test('one reader gives credit once per story, to the last comment that moved them', async () => {
    const [anna, ben, cleo] = [await trusted(), await trusted(), await db.member()];
    const [first, second] = [await say(anna, 'One.'), await say(ben, 'Two.')];
    await pick(cleo, 1);
    await credit(cleo, first, 2);
    await credit(cleo, second, 3);
    expect((await thread()).map(({ minds }) => minds)).toEqual([0, 1]);
  });
});

describe('the thread', () => {
  test('replies can answer replies, down to five levels, and keep the quote they are about', async () => {
    const anna = await trusted();
    let id = await say(anna, 'Level 1', null, 'lincoln-no-one-man');
    for (let level = 2; level <= 5; level++) id = await say(anna, `Level ${level}`, id);
    await expect(say(anna, 'Level 6', id)).rejects.toThrow('bad_request');
    const rows = await thread();
    expect(rows.map(({ depth }) => depth)).toEqual([0, 1, 2, 3, 4]);
    expect(new Set(rows.map(({ quote }) => quote))).toEqual(new Set(['lincoln-no-one-man']));
  });

  test('comments about the story and about its quotes share one thread', async () => {
    const anna = await trusted();
    await say(anna, 'About the story.');
    await say(anna, 'About a quote.', null, 'lincoln-no-one-man');
    await say(anna, 'Somewhere else.', null, null, 'national-debt');
    expect((await thread()).map(({ quote, body }) => [quote, body])).toEqual([[null, 'About the story.'], ['lincoln-no-one-man', 'About a quote.']]);
  });

  test('a removed comment keeps an empty place only while something under it can be read', async () => {
    const [anna, ben] = [await trusted(), await trusted()];
    const top = await say(anna, 'Top.');
    const middle = await say(ben, 'Middle.', top);
    const bottom = await say(ben, 'Bottom.', middle);
    await db.as(anna, 'select remove_my_comment($1)', [top]);
    await db.as(ben, 'select remove_my_comment($1)', [middle]);
    expect((await thread()).map(({ name, body, status }) => [name, body, status])).toEqual([
      [null, null, 'removed'], [null, null, 'removed'], ['Reader 4', 'Bottom.', 'shown'],
    ].map((row) => (row[0] ? [expect.any(String), row[1], row[2]] : row)));
    await db.as(ben, 'select remove_my_comment($1)', [bottom]);
    expect(await thread()).toEqual([]);
  });

  test('only its writer sees a waiting or reported comment', async () => {
    const [anna, ben] = [await db.member(), await trusted()];
    await say(anna, 'First ever.');
    expect(await thread(ben)).toEqual([]);
    expect(await thread(anna)).toMatchObject([{ status: 'waiting', mine: true }]);
    const id = await say(ben, 'Hot take.');
    await db.as(await db.member(), 'select report_comment($1)', [id]);
    expect(await thread()).toEqual([]);
    expect(await thread(ben)).toMatchObject([{ status: 'hidden', mine: true }]);
  });
});

describe('the front page', () => {
  test('it prints a story\'s best liked comment once three people like it', async () => {
    const [anna, ben] = [await trusted('Anna'), await trusted('Ben')];
    const [first, second] = [await say(anna, 'Good.'), await say(ben, 'Better.')];
    const fans = [await db.member(), await db.member(), await db.member(), await db.member()];
    for (const fan of fans.slice(0, 2)) await like(fan, first);
    expect(await pulse()).toMatchObject([{ comments: 2, top_id: null, top_body: null }]);
    await like(fans[2]!, first);
    expect(await pulse()).toMatchObject([{ top_id: first, top_name: 'Anna', top_body: 'Good.', top_likes: 3 }]);
    for (const fan of fans) await like(fan, second);
    expect(await pulse()).toMatchObject([{ top_id: second, top_name: 'Ben', top_likes: 4 }]);
    await db.as(fans[0]!, 'select report_comment($1)', [second]);
    expect(await pulse()).toMatchObject([{ comments: 1, top_id: first }]);
  });
});

test('a member sees who answered them, but not their own replies', async () => {
  const [anna, ben] = [await trusted('Anna'), await trusted('Ben')];
  const top = await say(anna, 'Top.');
  const answer = await say(ben, 'I disagree.', top);
  await say(anna, 'Noted.', answer);
  expect(await db.as(anna, 'select * from my_replies()')).toMatchObject([{ id: answer, story: STORY, name: 'Ben', body: 'I disagree.' }]);
  await expect(db.as(null, 'select * from my_replies()')).rejects.toThrow(/permission denied/);
});

test('no browser can reach the new tables or helpers directly', async () => {
  const anna = await db.member();
  // Every private table has two locks: nobody but the owner is allowed in, and row security is on.
  const tables = await db.admin(`select relname as name, relrowsecurity as locked,
    has_table_privilege('anon', oid, 'select, insert, update, delete') as visitors, has_table_privilege('authenticated', oid, 'select, insert, update, delete') as members
    from pg_class where relnamespace = 'private'::regnamespace and relkind = 'r'`);
  expect(tables.map(({ name }) => name)).toEqual(expect.arrayContaining(['sides', 'likes', 'credits', 'comments', 'members', 'votes']));
  for (const { name, ...locks } of tables) {
    expect(locks, name).toEqual({ locked: true, visitors: false, members: false });
    for (const person of [null, anna]) await expect(db.as(person, `select * from private.${name}`)).rejects.toThrow(/permission denied/);
  }
  const open = await db.admin(`select proname from pg_proc p where pronamespace = 'public'::regnamespace and has_function_privilege('anon', p.oid, 'execute') order by proname`);
  expect(open.map(({ proname }) => proname)).toEqual(['quote_scores', 'quote_talk', 'send_message', 'site_needs', 'story_pulse', 'story_thread']);
});
