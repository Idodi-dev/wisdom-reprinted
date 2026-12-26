import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { openDatabase, type Database } from './database.ts';

let db: Database;
let owner: string;
beforeAll(async () => {
  db = await openDatabase();
  owner = await db.member('The Owner');
  await db.admin('update private.members set can_review = true where user_id = $1', [owner]);
}, 30_000);
afterAll(() => db.close());

const add = async (user: string | null, story: string, body = 'A thought.', parent: number | null = null, quote: string | null = null) =>
  (await db.as(user, 'select add_comment($1, $2, $3, $4) as status', [story, quote, parent, body]))[0].status;
const list = (user: string | null, story: string, quote: string | null = null) =>
  db.as(user, 'select id::int, parent::int, name, body, status, mine from list_comments($1, $2)', [story, quote]);
const review = (user: string, id: number, decision: string) => db.as(user, 'select review_comment($1, $2)', [id, decision]);
const queue = (user: string) => db.as(user, 'select id::int, story, quote, name, body, reason from review_queue()');
const report = async (user: string | null, id: number) => (await db.as(user, 'select report_comment($1) as result', [id]))[0].result;
const newest = async (story: string) => (await db.admin('select max(id)::int as id from private.comments where story = $1', [story]))[0].id;
/** A member whose first comment has been approved. */
const regular = async (name?: string) => {
  const id = await db.member(name);
  await db.admin('update private.members set approved = true where user_id = $1', [id]);
  return id;
};

describe('posting', () => {
  test('a first comment waits, and later ones appear at once after it is approved', async () => {
    const [writer, reader] = [await db.member('Writer'), await db.member()];
    expect(await add(writer, 'first')).toBe('waiting');
    const id = await newest('first');
    expect(await list(writer, 'first')).toEqual([{ id, parent: null, name: 'Writer', body: 'A thought.', status: 'waiting', mine: true }]);
    for (const other of [reader, null]) expect(await list(other, 'first')).toEqual([]);

    await review(owner, id, 'approve');
    expect(await list(null, 'first')).toEqual([{ id, parent: null, name: 'Writer', body: 'A thought.', status: 'shown', mine: false }]);
    expect(await add(writer, 'first', 'Another.')).toBe('shown');
    expect((await list(null, 'first')).map((comment) => comment.body)).toEqual(['A thought.', 'Another.']);
  });

  test("the owner's own comments never wait", async () => {
    expect(await add(owner, 'by-owner')).toBe('shown');
  });

  test('comments on a story and on each of its quotes are kept apart and counted', async () => {
    const writer = await regular();
    await add(writer, 'apart', 'On the story');
    await add(writer, 'apart', 'On a quote', null, 'a-quote');
    await add(writer, 'apart', 'On a quote too', null, 'a-quote');
    expect((await list(null, 'apart')).map((comment) => comment.body)).toEqual(['On the story']);
    expect(await list(null, 'apart', 'a-quote')).toHaveLength(2);
    expect(await db.as(null, 'select * from comment_counts($1) order by total', ['apart'])).toEqual([{ quote: null, total: 1 }, { quote: 'a-quote', total: 2 }]);
  });

  test('replies go one level deep, under their own comment', async () => {
    const writer = await regular();
    await add(writer, 'thread', 'One');
    const one = await newest('thread');
    await add(writer, 'thread', 'Two');
    await add(writer, 'thread', 'Reply to one', one);
    const reply = await newest('thread');
    expect((await list(null, 'thread')).map((comment) => comment.body)).toEqual(['One', 'Reply to one', 'Two']);

    await expect(add(writer, 'thread', 'Too deep', reply)).rejects.toThrow('bad_request');
    await expect(add(writer, 'elsewhere', 'Wrong story', one)).rejects.toThrow('bad_request');
    await expect(add(writer, 'thread', 'Wrong quote', one, 'a-quote')).rejects.toThrow('bad_request');
    await expect(add(writer, 'thread', 'No such comment', 999999)).rejects.toThrow('bad_request');
  });

  test('blank, endless and misplaced comments are refused', async () => {
    const writer = await regular();
    for (const body of ['', ' \n\t ', 'x'.repeat(1001), null]) await expect(add(writer, 'text', body as string)).rejects.toThrow('bad_request');
    await expect(add(writer, 'Not An Id')).rejects.toThrow('bad_request');
    await expect(add(writer, 'text', 'Hi', null, 'Not An Id')).rejects.toThrow('bad_request');
    expect(await add(writer, 'text', `  ${'é'.repeat(1000)}\n\n`)).toBe('shown');
    expect((await list(null, 'text'))[0].body).toBe('é'.repeat(1000));
    await add(writer, 'text', 'One\n\n\n\n\nTwo');
    expect((await list(null, 'text'))[1].body).toBe('One\n\nTwo');
  });

  test('three comments can wait at once, and ten can be posted in an hour', async () => {
    const newcomer = await db.member();
    for (let i = 0; i < 3; i++) await add(newcomer, 'limits');
    await expect(add(newcomer, 'limits')).rejects.toThrow('too_many');

    const writer = await regular();
    for (let i = 0; i < 10; i++) await add(writer, 'limits');
    await expect(add(writer, 'limits')).rejects.toThrow('too_many');
    // Deleting a comment doesn't make room for more.
    await db.as(writer, 'select remove_my_comment($1)', [await newest('limits')]);
    await expect(add(writer, 'limits')).rejects.toThrow('too_many');
    await db.admin(`update private.comments set posted = posted - interval '61 minutes' where user_id = $1`, [writer]);
    expect(await add(writer, 'limits')).toBe('shown');
  });

  test('only members who are not blocked can post or report', async () => {
    await expect(add(null, 'who')).rejects.toThrow(/permission denied/);
    await expect(add(await db.signUp(), 'who')).rejects.toThrow('not_member');
    const blocked = await regular();
    await db.admin('update private.members set blocked = true where user_id = $1', [blocked]);
    await expect(add(blocked, 'who')).rejects.toThrow('blocked');
    await expect(report(blocked, 1)).rejects.toThrow('blocked');
  });
});

describe('reporting', () => {
  test('one report hides a comment until the owner looks, and a cleared comment stays up', async () => {
    const [writer, first, second] = [await regular('Reported Writer'), await db.member(), await db.member()];
    await add(writer, 'report', 'Debatable');
    const id = await newest('report');
    expect(await report(first, id)).toBe('hidden');
    expect(await report(second, id)).toBe('hidden');
    expect(await list(null, 'report')).toEqual([]);
    expect(await list(writer, 'report')).toMatchObject([{ body: 'Debatable', status: 'hidden', mine: true }]);
    expect(await db.as(null, 'select * from comment_counts($1)', ['report'])).toEqual([]);
    expect((await queue(owner)).find((item) => item.id === id)).toEqual({ id, story: 'report', quote: null, name: 'Reported Writer', body: 'Debatable', reason: 'reported' });

    await review(owner, id, 'approve');
    expect(await list(null, 'report')).toHaveLength(1);
    expect(await report(await db.member(), id)).toBe('kept');
    expect(await list(null, 'report')).toHaveLength(1);
    // The owner can still take it down after a change of mind.
    expect(await report(owner, id)).toBe('hidden');
    expect(await list(null, 'report')).toEqual([]);
  });

  test('people can report ten comments a day, and not their own or hidden ones', async () => {
    const [writer, reporter] = [await regular(), await db.member()];
    for (let i = 0; i < 10; i++) await add(writer, 'spree');
    const last = await newest('spree');
    await expect(report(writer, last)).rejects.toThrow('bad_request');
    await expect(report(reporter, 999999)).rejects.toThrow('bad_request');
    for (let i = 0; i < 10; i++) await report(reporter, last - i);
    const other = await regular();
    await add(other, 'spree-two');
    await expect(report(reporter, await newest('spree-two'))).rejects.toThrow('too_many');
    // Reporting the same comment again is not a new report.
    expect(await report(reporter, last)).toBe('hidden');

    const newcomer = await db.member();
    await add(newcomer, 'still-waiting');
    await expect(report(await db.member(), await newest('still-waiting'))).rejects.toThrow('bad_request');
  });
});

describe('people who try to get around the rules', () => {
  test('deleting an account and joining again does not allow more reports', async () => {
    const writer = await regular();
    for (let i = 0; i < 10; i++) await add(writer, 'fresh-start');
    await db.admin(`update private.comments set posted = posted - interval '61 minutes' where user_id = $1`, [writer]);
    await add(writer, 'fresh-start');
    const last = await newest('fresh-start');

    const join = async (name: string) => {
      const id = await db.signUp('returning@example.com');
      await db.as(id, 'select join_site($1, true)', [name]);
      return id;
    };
    const before = await join('Before');
    for (let i = 1; i <= 10; i++) await report(before, last - i);
    await db.as(before, 'select delete_my_account()');
    const after = await join('After');
    await expect(report(after, last)).rejects.toThrow('too_many');

    // A day later they can report again, and the old record is erased.
    await db.admin(`update private.report_log set reported_at = reported_at - interval '25 hours'`);
    expect(await report(after, last)).toBe('hidden');
    expect(await db.admin('select count(*)::int as total from private.report_log')).toEqual([{ total: 1 }]);
  });

  test('deleting a reported comment means the next one waits for review', async () => {
    const [writer, reader] = [await regular(), await db.member()];
    await add(writer, 'dodge', 'Fine');
    await db.as(writer, 'select remove_my_comment($1)', [await newest('dodge')]);
    expect(await add(writer, 'dodge', 'Nasty')).toBe('shown');
    await report(reader, await newest('dodge'));
    await db.as(writer, 'select remove_my_comment($1)', [await newest('dodge')]);
    expect(await add(writer, 'dodge', 'Nasty again')).toBe('waiting');
  });

  test('the owner can take down any number of comments', async () => {
    const [one, two] = [await regular(), await regular()];
    for (const writer of [one, two]) for (let i = 0; i < 8; i++) await add(writer, 'clean-up');
    for (const { id } of await list(null, 'clean-up')) await report(owner, id);
    expect(await list(null, 'clean-up')).toEqual([]);
  });

  test('blocking hides everything the person posted that the owner has not approved', async () => {
    const [writer, reader] = [await db.member('Spammer'), await db.member()];
    await add(writer, 'spam', 'Hello');
    await review(owner, await newest('spam'), 'approve');
    for (let i = 0; i < 5; i++) await add(writer, 'spam', `Buy hats ${i}`);
    const last = await newest('spam');
    await report(reader, last);
    await review(owner, last, 'block');
    expect((await list(null, 'spam')).map((comment) => comment.body)).toEqual(['Hello']);
    const hidden = (await queue(owner)).filter((item) => item.story === 'spam');
    expect(hidden.map((item) => item.reason)).toEqual(Array(4).fill('blocked'));

    // The owner can bring one back, and clear the rest at once.
    await review(owner, hidden[0].id, 'approve');
    await review(owner, hidden[1].id, 'block');
    expect((await queue(owner)).filter((item) => item.story === 'spam')).toEqual([]);
    expect((await list(null, 'spam')).map((comment) => comment.body)).toEqual(['Hello', 'Buy hats 0']);
  });

  test('a blocked person stays out even if their account is deleted from the dashboard', async () => {
    const writer = await db.signUp('troll@example.com');
    await db.as(writer, 'select join_site($1, true)', ['Troll']);
    await add(writer, 'dashboard');
    await review(owner, await newest('dashboard'), 'block');
    await db.admin('delete from auth.users where id = $1', [writer]);
    const again = await db.signUp('Troll@example.com');
    await expect(db.as(again, 'select join_site($1, true)', ['Troll Two'])).rejects.toThrow('blocked');
  });
});

describe('removing', () => {
  test('a removed comment keeps its place only while it has replies', async () => {
    const [writer, other] = [await regular('Remover'), await regular('Replier')];
    await add(writer, 'gone', 'Parent');
    const parent = await newest('gone');
    await expect(db.as(other, 'select remove_my_comment($1)', [parent])).rejects.toThrow('bad_request');
    await add(other, 'gone', 'Reply', parent);
    const reply = await newest('gone');
    await db.as(writer, 'select remove_my_comment($1)', [parent]);
    for (const viewer of [null, writer]) {
      expect(await list(viewer, 'gone')).toMatchObject([{ id: parent, name: null, body: null, status: 'removed' }, { id: reply, body: 'Reply' }]);
    }
    expect(await db.admin('select body from private.comments where id = $1', [parent])).toEqual([{ body: '' }]);
    await db.as(other, 'select remove_my_comment($1)', [reply]);
    expect(await list(null, 'gone')).toEqual([]);
  });

  test('a hidden comment with replies says so without showing what it said', async () => {
    const [writer, other] = [await regular(), await regular()];
    await add(writer, 'under-review', 'Parent');
    const parent = await newest('under-review');
    await add(other, 'under-review', 'Reply', parent);
    await report(other, parent);
    expect(await list(null, 'under-review')).toMatchObject([{ name: null, body: null, status: 'hidden' }, { body: 'Reply', status: 'shown' }]);
    await expect(add(other, 'under-review', 'Another', parent)).rejects.toThrow('bad_request');
  });

  test("deleting an account blanks its comments and keeps other people's replies", async () => {
    const [writer, other] = [await regular('Leaver'), await regular()];
    await add(writer, 'left', 'Something private');
    const parent = await newest('left');
    await add(other, 'left', 'Reply', parent);
    await db.as(writer, 'select delete_my_account()');
    expect(await list(null, 'left')).toMatchObject([{ name: null, body: null, status: 'removed' }, { body: 'Reply' }]);
    expect(await db.admin(`select from private.comments where body like '%private%'`)).toEqual([]);
  });
});

describe('reviewing', () => {
  test('only the owner can review', async () => {
    const member = await regular();
    await add(member, 'power');
    const id = await newest('power');
    await expect(queue(member)).rejects.toThrow('not_reviewer');
    await expect(review(member, id, 'remove')).rejects.toThrow('not_reviewer');
    await expect(db.as(null, 'select * from review_queue()')).rejects.toThrow(/permission denied/);
  });

  test('the owner sees new and reported comments, and can remove one', async () => {
    const newcomer = await db.member('Newcomer');
    await add(newcomer, 'inbox', 'Hello', null, 'a-quote');
    const id = await newest('inbox');
    expect((await queue(owner)).find((item) => item.id === id)).toEqual({ id, story: 'inbox', quote: 'a-quote', name: 'Newcomer', body: 'Hello', reason: 'new' });
    await expect(review(owner, id, 'shrug')).rejects.toThrow('bad_request');
    await review(owner, id, 'remove');
    expect((await queue(owner)).some((item) => item.id === id)).toBe(false);
    expect(await list(newcomer, 'inbox', 'a-quote')).toEqual([]);
    expect(await add(newcomer, 'inbox')).toBe('waiting');
    await expect(review(owner, id, 'approve')).rejects.toThrow('bad_request');
  });

  test('blocking clears what the person had waiting and stops them posting', async () => {
    const newcomer = await db.member();
    for (let i = 0; i < 3; i++) await add(newcomer, 'block');
    await review(owner, await newest('block'), 'block');
    expect((await queue(owner)).filter((item) => item.story === 'block')).toEqual([]);
    await expect(add(newcomer, 'block')).rejects.toThrow('blocked');
  });

  test('the owner cannot block their own account by mistake', async () => {
    await add(owner, 'own-goal');
    const id = await newest('own-goal');
    await report(await db.member(), id);
    await expect(review(owner, id, 'block')).rejects.toThrow('bad_request');
    await review(owner, id, 'approve');
  });
});
