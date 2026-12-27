import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { openDatabase, type Database } from './database.ts';

const STORY = 'who-decides-war';
let db: Database;
let owner: string;
const setUp = async (before?: string) => {
  db = await openDatabase(before);
  owner = await db.member('The Owner');
  await db.admin('update private.members set can_review = true where user_id = $1', [owner]);
};
beforeEach(() => setUp());
afterEach(() => db.close());

/** A member whose comments appear right away. */
async function trusted(name?: string) {
  const id = await db.member(name);
  await db.admin('update private.members set approved = true where user_id = $1', [id]);
  return id;
}
const say = async (user: string, body = 'A thought.', parent: number | null = null, quote: string | null = null, story = STORY) => {
  const [{ status }] = await db.as(user, 'select add_comment($1, $2, $3, $4) as status', [story, quote, parent, body]);
  return { status, id: Number((await db.admin('select max(id) as id from private.comments'))[0].id) };
};
const pick = (user: string, side: number | null, story = STORY) => db.as(user, 'select * from pick_side($1, $2)', [story, side]);
const vote = (user: string, fits: boolean | null, quote = 'a-quote') => db.as(user, 'select * from cast_vote($1, $2, $3)', [STORY, quote, fits]);
const like = (user: string, id: number, on = true) => db.as(user, 'select like_comment($1, $2)', [id, on]);
const turn = (user: string | null, name: string, on: boolean) => db.as(user, 'select set_switch($1, $2)', [name, on]);
const overview = async (user: string | null = owner) => (await db.as(user, 'select * from overview()'))[0];
const needs = async () => (await db.as(null, 'select * from site_needs() as need')).map(({ need }) => need).sort();
const send = (body: string | null, reply: string | null = null, user: string | null = null) => db.as(user, 'select send_message($1, $2)', [body, reply]);

describe('the off switches', () => {
  test('only the owner can use them, and only the ones there are', async () => {
    await expect(turn(await trusted(), 'comments', false)).rejects.toThrow('not_reviewer');
    await expect(turn(null, 'comments', false)).rejects.toThrow(/permission denied/);
    await expect(turn(owner, 'gravity', false)).rejects.toThrow('bad_request');
    await expect(turn(owner, 'comments', null as never)).rejects.toThrow('bad_request');
    expect(await overview()).toMatchObject({ comments: true, votes: true, joining: true, hold: false });
    await turn(owner, 'hold', true);
    expect(await overview()).toMatchObject({ comments: true, votes: true, joining: true, hold: true });
  });

  test('pausing comments stops new ones, but not deleting, reporting or the owner', async () => {
    const [anna, ben] = [await trusted(), await trusted()];
    const [mine, theirs] = [await say(anna, 'Mine.'), await say(ben, 'Theirs.')];
    await turn(owner, 'comments', false);
    await expect(say(anna)).rejects.toThrow('comments_paused');
    await db.as(anna, 'select report_comment($1)', [theirs.id]);
    await db.as(anna, 'select remove_my_comment($1)', [mine.id]);
    expect((await say(owner, 'Comments are paused.')).status).toBe('shown');
    await turn(owner, 'comments', true);
    expect((await say(anna)).status).toBe('shown');
  });

  test('pausing votes stops every kind of vote, but people can still take theirs back', async () => {
    const [anna, ben] = [await trusted(), await db.member()];
    const { id } = await say(anna);
    await pick(ben, 1);
    await vote(ben, true);
    await like(ben, id);
    await turn(owner, 'votes', false);
    const cleo = await trusted();
    for (const attempt of [() => pick(ben, 2), () => pick(cleo, 1), () => vote(ben, false), () => vote(cleo, true), () => like(cleo, id), () => db.as(ben, 'select credit_comment($1, 2)', [id])]) {
      await expect(attempt()).rejects.toThrow('votes_paused');
    }
    expect(await pick(ben, null)).toEqual([{ side1: 0, side2: 0, both: 0 }]);
    expect(await vote(ben, null)).toEqual([{ fits: 0, total: 0 }]);
    await like(ben, id, false);
    await db.as(ben, 'select delete_my_account()');
  });

  test('pausing new accounts keeps newcomers out and members in', async () => {
    const newcomer = await db.signUp();
    await turn(owner, 'joining', false);
    await expect(db.as(newcomer, `select join_site('New Reader', true)`)).rejects.toThrow('joining_paused');
    expect(await pick(owner, 1)).toEqual([{ side1: 1, side2: 0, both: 0 }]);
    await turn(owner, 'joining', true);
    await db.as(newcomer, `select join_site('New Reader', true)`);
  });

  test('holding comments makes everyone but the owner wait', async () => {
    const anna = await trusted();
    await turn(owner, 'hold', true);
    expect((await say(anna)).status).toBe('waiting');
    expect((await say(owner)).status).toBe('shown');
    await turn(owner, 'hold', false);
    expect((await say(anna)).status).toBe('shown');
  });
});

describe('saved totals', () => {
  /** What the saved numbers should be, counted from scratch. */
  const recount = async () => ({
    stories: await db.admin(`
      with stories as (select story from private.sides union select story from private.comments)
      select t.story,
        (select count(*)::int from private.sides s join private.members m using (user_id) where not m.blocked and s.story = t.story and side = 1) as side1,
        (select count(*)::int from private.sides s join private.members m using (user_id) where not m.blocked and s.story = t.story and side = 2) as side2,
        (select count(*)::int from private.sides s join private.members m using (user_id) where not m.blocked and s.story = t.story and side = 3) as "both",
        (select count(*)::int from private.comments c where c.story = t.story and c.status = 'shown') as comments,
        (select c.id from private.comments c where c.story = t.story and c.status = 'shown' and private.like_count(c.id) >= 3 order by private.like_count(c.id) desc, c.id limit 1) as top_id
      from stories t order by 1`),
    quotes: await db.admin(`select story, quote, (count(*) filter (where fits))::int as fits, count(*)::int as total
      from private.votes join private.members m using (user_id) where not m.blocked group by 1, 2 order by 1, 2`),
    favor: await db.admin('select id, private.like_count(id) as likes, private.mind_count(id) as minds from private.comments order by id'),
  });
  const saved = async () => ({
    stories: await db.admin('select story, side1, side2, "both", comments, top_id from story_pulse() order by 1'),
    quotes: await db.admin('select * from quote_scores() order by 1, 2'),
    favor: await db.admin('select id, likes, minds from private.comments order by id'),
  });
  const check = async () => {
    const real = await recount();
    real.stories = real.stories.filter(({ side1, side2, both, comments }) => side1 + side2 + both + comments > 0);
    expect(await saved()).toEqual(real);
  };

  test('they always match a full recount, whatever people do', async () => {
    let seed = 20261226;
    const pickOne = <T,>(from: T[]): T => { seed = (seed * 48271) % 2147483647; return from[seed % from.length]!; };
    const people: string[] = [];
    for (let i = 0; i < 9; i++) people.push(await trusted());
    const stories = ['story-a', 'story-b'];
    const ids = async (where = `status = 'shown'`) => (await db.admin(`select id from private.comments where ${where}`)).map(({ id }) => Number(id));
    const deeds: (() => Promise<unknown>)[] = [
      async () => pick(pickOne(people), pickOne([1, 2, 3, null]), pickOne(stories)),
      async () => vote(pickOne(people), pickOne([true, false, null]), pickOne(['q-1', 'q-2'])),
      async () => say(pickOne(people), 'Words.', pickOne([null, null, ...(await ids())]), null, pickOne(stories)),
      async () => like(pickOne(people), pickOne(await ids()), pickOne([true, true, true, false])),
      async () => like(pickOne(people), pickOne((await ids()).slice(0, 3))),
      async () => db.as(pickOne(people), 'select credit_comment($1, $2)', [pickOne(await ids()), pickOne([1, 2, 3])]),
      async () => db.as(pickOne(people), 'select remove_my_comment($1)', [pickOne(await ids())]),
      async () => db.as(pickOne(people), 'select report_comment($1)', [pickOne(await ids())]),
      async () => db.as(owner, 'select review_comment($1, $2)', [pickOne(await ids(`status = 'reported'`)), pickOne(['approve', 'approve', 'remove'])]),
      async () => db.admin('update private.members set blocked = not blocked where user_id = $1', [pickOne(people)]),
    ];
    let worked = 0;
    for (let turnNumber = 0; turnNumber < 400; turnNumber++) {
      // Many of these are refused, such as liking your own comment. That's part of the test.
      try { await pickOne(deeds)(); worked++; } catch {}
      if (turnNumber % 25 === 0) await check();
      if (turnNumber % 40 === 0) await db.admin(`update private.comments set posted = posted - interval '2 hours'`);
    }
    expect(worked).toBeGreaterThan(150);
    for (const person of people.slice(0, 4)) {
      await db.admin('delete from auth.users where id = $1', [person]);
      await check();
    }
  }, 30_000);

  test('credit that moves to another comment leaves the first one', async () => {
    const [anna, ben, cleo] = [await trusted(), await trusted(), await db.member()];
    const [first, second] = [await say(anna, 'One.'), await say(ben, 'Two.')];
    await pick(cleo, 1);
    await db.as(cleo, 'select credit_comment($1, 2)', [first.id]);
    await db.as(cleo, 'select credit_comment($1, 3)', [second.id]);
    expect((await saved()).favor.map(({ minds }) => minds)).toEqual([0, 1]);
  });

  test('a database that is already in use gets its totals when this is added', async () => {
    await db.close();
    await setUp('0004');
    const [anna, ben, cleo, dora] = [await trusted('Anna'), await trusted(), await trusted(), await trusted()];
    const { id } = await say(anna, 'Old comment.');
    const reply = await say(ben, 'Old reply.', id);
    for (const fan of [ben, cleo, dora]) await like(fan, id);
    await pick(ben, 1);
    await db.as(ben, 'select credit_comment($1, 2)', [id]);
    await vote(cleo, true);
    await db.migrate('0004');
    await check();
    expect(await db.as(null, 'select * from story_pulse()')).toMatchObject([{ story: STORY, side2: 1, comments: 2, top_id: id, top_name: 'Anna', top_likes: 3 }]);
    expect(await db.as(null, 'select id, minds, threads, below from story_thread($1)', [STORY])).toEqual([
      { id, minds: 1, threads: 1, below: 1 }, { id: reply.id, minds: 0, threads: 1, below: 1 }]);
  });
});

describe('long discussions', () => {
  const page = (skip = 0, order = 'top', user: string | null = null) => db.as(user, 'select * from story_thread($1, $2, $3)', [STORY, order, skip]);
  const around = (id: number, user: string | null = null) => db.as(user, 'select * from story_thread($1, p_around => $2)', [STORY, id]);
  const fill = (count: number, parent: number | null = null) => db.admin(`
    insert into private.comments (story, parent, depth, user_id, body, status)
    select $1, $2, case when $2::bigint is null then 0 else 1 end, $3, 'Comment ' || n, 'shown' from generate_series(1, $4) n returning id`, [STORY, parent, owner, count]);

  test('threads come ten at a time, each once, best first or newest first', async () => {
    const ids = (await fill(25)).map(({ id }) => Number(id));
    const fans = [await db.member(), await db.member()];
    await like(fans[0]!, ids[3]!);
    await like(fans[1]!, ids[3]!);
    await fill(1, ids[7]);
    const pages = [await page(0), await page(10), await page(20), await page(30)];
    expect(pages.map((rows) => rows.filter(({ parent }) => parent === null).length)).toEqual([10, 10, 5, 0]);
    expect(new Set(pages.flat().map(({ id }) => id)).size).toBe(26);
    expect(new Set(pages.flat().map(({ threads }) => threads))).toEqual(new Set([25]));
    // The two that people reacted to are on the first page, though they are old.
    expect(pages[0]!.map(({ id }) => Number(id))).toEqual(expect.arrayContaining([ids[3], ids[7]]));
    const newest = (await page(0, 'new')).map(({ id }) => Number(id));
    expect(newest).toEqual(ids.slice(-10));
  });

  test('a very long thread is cut short, and can be opened in full', async () => {
    const [top] = await fill(1);
    await fill(100, Number(top.id));
    const short = await page();
    expect(short).toHaveLength(61);
    expect(short[0]).toMatchObject({ id: top.id, below: 100 });
    const last = Number((await db.admin('select max(id) as id from private.comments'))[0].id);
    expect(await around(last)).toHaveLength(101);
  });

  test('comments nobody else can see are not counted, and never fill up a page', async () => {
    await fill(3);
    await db.admin(`insert into private.comments (story, user_id, body, status) select $1, $2, 'x', 'waiting' from generate_series(1, 12)`, [STORY, owner]);
    const rows = await page();
    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatchObject({ threads: 3 });
  });

  test('a link to a comment nobody may see opens nothing', async () => {
    const newcomer = await db.member();
    const { id } = await say(newcomer, 'Waiting.');
    expect(await around(id)).toEqual([]);
    expect(await around(id, newcomer)).toMatchObject([{ body: 'Waiting.' }]);
    expect(await around(999)).toEqual([]);
  });

  test('each quote says how many comments are about it', async () => {
    const anna = await trusted();
    const { id } = await say(anna, 'On his words.', null, 'a-quote');
    await say(anna, 'More.', id);
    await say(await db.member(), 'Waiting.', null, 'a-quote');
    await say(anna, 'On the story.');
    expect(await db.as(null, 'select * from quote_talk($1)', [STORY])).toEqual([{ quote: 'a-quote', total: 2 }]);
  });
});

describe('messages to the owner', () => {
  test('anyone can send one, and only the owner can read or clear them', async () => {
    const anna = await db.member();
    await send('  There is a mistake in the war story.  ', ' reader@example.com ');
    await send('Hello from a member.', null, anna);
    expect(await overview()).toMatchObject({ messages: 2 });
    const [first, second] = await db.as(owner, 'select * from read_messages()');
    expect([first, second]).toMatchObject([{ body: 'There is a mistake in the war story.', reply_to: 'reader@example.com' }, { body: 'Hello from a member.', reply_to: null }]);
    for (const person of [anna]) {
      await expect(db.as(person, 'select * from read_messages()')).rejects.toThrow('not_reviewer');
      await expect(db.as(person, 'select clear_message($1)', [first.id])).rejects.toThrow('not_reviewer');
    }
    await db.as(owner, 'select clear_message($1)', [first.id]);
    expect(await db.admin('select body from private.messages')).toEqual([{ body: 'Hello from a member.' }]);
  });

  test('empty, endless and badly addressed messages are refused, and the inbox can fill up', async () => {
    for (const body of ['', '   ', null, 'x'.repeat(2001)]) await expect(send(body)).rejects.toThrow('bad_request');
    for (const reply of ['nobody', 'a@b', 'two words@example.com', `${'x'.repeat(250)}@example.com`]) await expect(send('Hello.', reply)).rejects.toThrow('bad_email');
    await send('No address.', '  ');
    for (let i = 0; i < 29; i++) await send(`Message ${i}`);
    await expect(send('One too many this hour.')).rejects.toThrow('inbox_full');
    await db.admin(`update private.messages set sent = sent - interval '2 hours'`);
    await send('An hour later.');
    await db.admin(`insert into private.messages (body, sent) select 'x', now() - interval '3 hours' from generate_series(1, 200)`);
    await expect(send('No room.')).rejects.toThrow('inbox_full');
  });
});

describe('knowing when something is wrong', () => {
  test('a quiet site needs nothing', async () => {
    await say(await db.member());
    await send('Hello.');
    expect(await needs()).toEqual([]);
  });

  test('comments, reports and messages left for a day are mentioned', async () => {
    const { id } = await say(await db.member());
    await db.admin(`update private.comments set posted = now() - interval '25 hours'`);
    expect(await needs()).toEqual(['waiting']);
    await db.as(owner, `select review_comment($1, 'approve')`, [id]);
    expect(await needs()).toEqual([]);
    await send('Hello.');
    await db.admin(`update private.messages set sent = now() - interval '25 hours'`);
    expect(await needs()).toEqual(['waiting']);
  });

  test('a pile of reports, a flood of comments or a rush of accounts is mentioned at once', async () => {
    const writer = await trusted();
    await db.admin(`insert into private.comments (story, user_id, body, status) select 'a', $1, 'x', 'reported' from generate_series(1, 5)`, [writer]);
    expect(await needs()).toEqual(['reports']);
    await db.admin(`insert into private.comments (story, user_id, body, status) select 'a', $1, 'x', 'shown' from generate_series(1, 60)`, [writer]);
    expect(await needs()).toEqual(['comment_rush', 'reports']);
    await db.admin(`insert into auth.users (email) select n || '@rush.example' from generate_series(1, 100) n`);
    await db.admin(`insert into private.members (user_id, name) select id, 'Rush ' || split_part(email, '@', 1) from auth.users where email like '%@rush.example'`);
    expect(await needs()).toEqual(['account_rush', 'comment_rush', 'reports']);
    // What the owner has already dealt with stops counting.
    await db.admin('update private.members set blocked = true where user_id = $1', [writer]);
    expect(await needs()).not.toContain('reports');
  });

  test('something left switched off is mentioned, so nobody forgets it', async () => {
    await turn(owner, 'votes', false);
    expect(await needs()).toEqual(['switched_off']);
  });
});

describe('the control panel', () => {
  test('it counts what is waiting and what is new, for the owner only', async () => {
    const [anna, ben] = [await trusted(), await db.member()];
    const { id } = await say(anna);
    await say(ben);
    await db.as(ben, 'select report_comment($1)', [id]);
    await db.admin(`update private.members set joined_at = now() - interval '2 days' where user_id = $1`, [anna]);
    expect(await overview()).toMatchObject({ waiting: 1, reported: 1, messages: 0, members: 3, new_members: 2, new_comments: 2, space: expect.any(Number) });
    await expect(overview(anna)).rejects.toThrow('not_reviewer');
    await expect(overview(null)).rejects.toThrow(/permission denied/);
  });

  test('reports come first, and fifty show at once', async () => {
    const anna = await trusted();
    await db.admin(`insert into private.comments (story, user_id, body, status) select 'a', $1, 'New ' || n, 'waiting' from generate_series(1, 60) n`, [anna]);
    await db.admin(`insert into private.comments (story, user_id, body, status) values ('a', $1, 'Bad', 'reported')`, [anna]);
    const queue = await db.as(owner, 'select * from review_queue()');
    expect(queue).toHaveLength(50);
    expect(queue.slice(0, 2)).toMatchObject([{ body: 'Bad', reason: 'reported' }, { body: 'New 1', reason: 'new' }]);
  });

  test('the owner cannot be blocked, not even by themselves', async () => {
    const { id } = await say(owner, 'My own.');
    await db.as(owner, 'select report_comment($1)', [id]);
    await expect(db.as(owner, "select review_comment($1, 'block')", [id])).rejects.toThrow('bad_request');
    await db.as(owner, "select review_comment($1, 'remove')", [id]);
    expect(await overview()).toMatchObject({ reported: 0 });
  });

  test('many comments can be approved or removed at once', async () => {
    const ids: number[] = [];
    for (let i = 0; i < 4; i++) ids.push((await say(await db.member(), `Comment ${i}`)).id);
    const decide = async (user: string, which: number[], decision: string) => (await db.as(user, 'select review_comments($1, $2) as done', [which, decision]))[0].done;
    await expect(decide(await trusted(), ids, 'approve')).rejects.toThrow('not_reviewer');
    await expect(decide(owner, ids, 'block')).rejects.toThrow('bad_request');
    expect(await decide(owner, ids.slice(0, 2), 'approve')).toBe(2);
    // One that is already dealt with is skipped, instead of stopping the rest.
    expect(await decide(owner, ids, 'remove')).toBe(2);
    expect((await db.as(null, 'select body from story_thread($1)', [STORY])).map(({ body }) => body)).toEqual(['Comment 0', 'Comment 1']);
  });
});
