import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { comment, signedIn, startService } from './service.ts';

const story = 'stories/settled-story/';
const section = (page: Page) => page.locator('#discussion');
const open = async (page: Page) => {
  await page.goto(story);
  await section(page).scrollIntoViewIfNeeded();
};
const item = (page: Page, text: string) => section(page).locator('li', { has: page.locator('> .body', { hasText: text }) });
const asked = (service: { calls: { name: string }[] }, name: string) => service.calls.filter((call) => call.name === name).length;
const box = (page: Page) => section(page).locator('#new-comment');

test('each story has one open thread, and the best comments rise to the top', async ({ page }) => {
  await startService(page, { comments: [
    comment(1, 'Quiet.'), comment(2, 'Liked.', { likes: 5 }), comment(3, 'Talked about.', { quote: 'first' }),
    comment(4, 'Answer.', { parent: 3 }), comment(5, 'Deeper answer.', { parent: 4 }), comment(6, 'Persuasive.', { minds: 3 }),
  ] });
  await open(page);
  await expect(page.locator('.discussion')).toHaveCount(1);
  await expect(section(page).locator('.thread > li > .body')).toHaveText(['Persuasive.', 'Liked.', 'Talked about.', 'Quiet.']);
  await expect(section(page).locator('li li li > .body')).toHaveText(['Deeper answer.']);
  await expect(section(page).getByText("Changed 3 readers' minds")).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Parts of this story' })).toContainText('Discussion (6)');
  await section(page).getByRole('button', { name: 'New' }).click();
  await expect(section(page).locator('.thread > li > .body')).toHaveText(['Persuasive.', 'Talked about.', 'Liked.', 'Quiet.']);
});

test('a long discussion loads ten threads at a time', async ({ page }) => {
  const service = await startService(page, { comments: Array.from({ length: 23 }, (_, i) => comment(i + 1, `Comment ${i + 1}.`)).concat(Array.from({ length: 6 }, (_, i) => comment(40 + i, `Reply ${i}.`, { parent: 23 }))) });
  await open(page);
  const threads = section(page).locator('.thread > li');
  await expect(threads).toHaveCount(10);
  await section(page).getByRole('button', { name: 'Show 3 more replies' }).click();
  await expect(section(page).locator('li li')).toHaveCount(6);
  await section(page).getByRole('button', { name: 'Show more (13 threads left)' }).click();
  await expect(threads).toHaveCount(20);
  // The reader carries on from the first new one.
  await expect(threads.nth(10)).toBeFocused();
  await section(page).getByRole('button', { name: 'Show more (3 threads left)' }).click();
  await expect(threads).toHaveCount(23);
  await expect(section(page).getByRole('button', { name: /Show more \(/ })).toHaveCount(0);
  // Everything is here now, so sorting doesn't ask again.
  const before = asked(service, 'story_thread');
  await section(page).getByRole('button', { name: 'New' }).click();
  await expect(threads.first()).toContainText('Comment 23.');
  expect(asked(service, 'story_thread')).toBe(before);
});

test('a thread with very many replies can be opened in full', async ({ page }) => {
  await startService(page, { comments: [comment(1, 'Popular.'), ...Array.from({ length: 80 }, (_, i) => comment(i + 2, `Reply ${i}.`, { parent: 1 }))] });
  await open(page);
  await section(page).getByRole('button', { name: 'Show the whole thread (80 replies)' }).click();
  await expect(section(page).locator('li li')).toHaveCount(80);
});

test('a new comment shows at once, even among many that rank above it', async ({ page }) => {
  await startService(page, { name: 'Anna', approved: true, comments: Array.from({ length: 30 }, (_, i) => comment(i + 1, `Comment ${i + 1}.`, { likes: 5 })) });
  await signedIn(page);
  await open(page);
  await box(page).fill('Late to this.');
  await section(page).getByRole('button', { name: 'Post comment' }).click();
  await expect(item(page, 'Late to this.')).toBeFocused();
  await expect(section(page).locator('.thread > li')).toHaveCount(11);
});

test('when comments are paused, the words stay in the box', async ({ page }) => {
  const service = await startService(page, { name: 'Anna', approved: true });
  service.switches.comments = false;
  await signedIn(page);
  await open(page);
  await box(page).fill('Keep me.');
  await section(page).getByRole('button', { name: 'Post comment' }).click();
  await expect(section(page).getByText('Comments are paused right now.')).toBeVisible();
  await expect(box(page)).toHaveValue('Keep me.');
});

test('a member can like a comment and take it back, but not like their own', async ({ page }) => {
  const service = await startService(page, { name: 'Anna', comments: [comment(1, 'Sharp.', { likes: 2 }), comment(2, 'Mine.', { mine: true, name: 'Anna', likes: 4 })] });
  await signedIn(page);
  await open(page);
  const like = item(page, 'Sharp.').getByRole('button', { name: /^Liked? .*Ben's comment$/ });
  await like.click();
  await expect(like).toHaveText('Liked (3)');
  await expect(like).toHaveAttribute('aria-pressed', 'true');
  await like.click();
  await expect(like).toHaveText('Like (2)');
  expect(service.calls.filter(({ name }) => name === 'like_comment').map(({ args }) => args.p_like)).toEqual([true, false]);
  await expect(item(page, 'Mine.')).toContainText('4 likes');
  await expect(item(page, 'Mine.').getByRole('button', { name: /^Like/ })).toHaveCount(0);
});

test('a comment that changes a mind moves that vote and gets the credit', async ({ page }) => {
  const service = await startService(page, { name: 'Anna', sides: { 'settled-story': 1 }, totals: { 'settled-story': [5, 4, 0] }, comments: [comment(1, 'Consider this.')] });
  await signedIn(page);
  await open(page);
  const vote = (side: number) => page.locator(`#stand-settled-story [data-side="${side}"]`);
  await expect(vote(1)).toHaveText(/60%/);
  await item(page, 'Consider this.').getByRole('button', { name: "This changed my mind, Ben's comment" }).click();
  // The side they are already on isn't offered.
  await expect(item(page, 'Consider this.').locator('.choices button')).toHaveText(['Choose the second', 'Both have a point', 'Cancel']);
  await item(page, 'Consider this.').getByRole('button', { name: 'Choose the second' }).click();
  await expect(section(page).getByText('Your vote moved to "Choose the second", and Ben gets the credit.')).toBeFocused();
  await expect(item(page, 'Consider this.')).toContainText("Changed one reader's mind");
  await expect(vote(2)).toHaveAttribute('aria-pressed', 'true');
  await expect(vote(2)).toHaveText(/50%/);
  expect(service.calls.find(({ name }) => name === 'credit_comment')!.args).toEqual({ p_id: 1, p_side: 2 });
});

test('someone who has not voted is not asked whether their mind changed', async ({ page }) => {
  await startService(page, { name: 'Anna', comments: [comment(1, 'Consider this.')] });
  await signedIn(page);
  await open(page);
  await expect(item(page, 'Consider this.').getByRole('button', { name: /changed my mind/ })).toHaveCount(0);
  await page.locator('#stand-settled-story [data-side="1"]').click();
  await expect(item(page, 'Consider this.').getByRole('button', { name: /changed my mind/ })).toBeVisible();
});

test('a quote leads into the same thread, with the quote attached', async ({ page }) => {
  const service = await startService(page, { name: 'Anna', approved: true, comments: [comment(1, 'Old point.', { quote: 'zephyr' })] });
  await signedIn(page);
  await page.goto(story);
  await page.locator('#r-zephyr .discuss').scrollIntoViewIfNeeded();
  await expect(page.locator('#r-zephyr .discuss')).toHaveText('Discuss this quote (1)');
  await page.locator('#r-first .discuss').click();
  await expect(box(page)).toBeFocused();
  await expect(section(page).locator('.about')).toContainText("About James Madison's quote.");
  await box(page).fill('On his words.');
  await section(page).getByRole('button', { name: 'Post comment' }).click();
  await expect(item(page, 'On his words.').getByRole('link', { name: "About James Madison's quote" })).toHaveAttribute('href', '#r-first');
  expect(service.calls.find(({ name }) => name === 'add_comment')!.args).toEqual({ p_story: 'settled-story', p_quote: 'first', p_parent: null, p_body: 'On his words.' });
  // The next comment is about the story again.
  await expect(section(page).locator('.about')).toBeEmpty();
});

test('a first comment waits for review, and says so', async ({ page }) => {
  await startService(page, { name: 'Anna', comments: [comment(1, 'Sharp.')] });
  await signedIn(page);
  await open(page);
  await box(page).fill('Hamilton said the same.');
  await section(page).getByRole('button', { name: 'Post comment' }).click();
  await expect(section(page).getByText('We check this before others can see it.')).toBeVisible();
  const mine = item(page, 'Hamilton said the same.');
  await expect(mine).toBeFocused();
  await expect(mine).toContainText('Only you can see this until we review it.');
  await expect(box(page)).toHaveValue('');
});

test('a regular member can reply to a reply, down to the deepest level', async ({ page }) => {
  const chain = [1, 2, 3, 4].map((id) => comment(id, `Level ${id}.`, { parent: id === 1 ? null : id - 1 }));
  await startService(page, { name: 'Anna', approved: true, comments: chain });
  await signedIn(page);
  await open(page);
  await item(page, 'Level 4.').locator('> .choices').getByRole('button', { name: 'Reply to Ben' }).click();
  await expect(section(page).getByRole('textbox', { name: 'Reply to Ben' })).toBeFocused();
  await section(page).getByRole('textbox', { name: 'Reply to Ben' }).fill('Level 5.');
  await section(page).getByRole('button', { name: 'Post reply' }).click();
  await expect(item(page, 'Level 5.')).toBeFocused();
  await expect(item(page, 'Level 5.').getByRole('button', { name: /^Reply/ })).toHaveCount(0);
});

test('a comment that could not be sent stays in the box', async ({ page }) => {
  const service = await startService(page, { name: 'Anna', approved: true });
  await signedIn(page);
  await open(page);
  await box(page).fill('Keep me.');
  service.down = true;
  await section(page).getByRole('button', { name: 'Post comment' }).click();
  await expect(section(page).getByText("We can't reach the service right now.").first()).toBeVisible();
  await expect(box(page)).toHaveValue('Keep me.');
  service.down = false;
  // A second press while the first is on its way must not post twice.
  service.delay = 300;
  await section(page).getByRole('button', { name: 'Post comment' }).dblclick();
  await expect(section(page).locator('.body')).toHaveText(['Keep me.']);
  expect(asked(service, 'add_comment')).toBe(1);
});

test('a signed-out reader can write first, sign in, and find their words waiting', async ({ page }) => {
  const service = await startService(page, { comments: [comment(1, 'Sharp.')] });
  await open(page);
  await expect(section(page).getByRole('button', { name: /Report|Delete/ })).toHaveCount(0);
  await box(page).fill('Hold this thought.');
  await section(page).getByRole('button', { name: 'Post comment' }).click();
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  await page.getByRole('link', { name: 'Yes' }).click();
  await page.getByLabel('Public name').fill('Anna');
  await page.getByLabel("I'm 13 or older").check();
  await page.getByRole('button', { name: 'Join' }).click();
  await expect(page).toHaveURL(/stories\/settled-story\/#discussion$/);
  await expect(box(page)).toHaveValue('Hold this thought.');
  await expect(box(page)).toBeInViewport();
  expect(asked(service, 'add_comment')).toBe(0);
  // Going to the account page later doesn't send them back again.
  await page.goto('account/');
  await expect(page.getByRole('heading', { name: 'Signed in as Anna' })).toBeVisible();
});

test('a reply written before signing in is still open afterwards', async ({ page }) => {
  await startService(page, { name: 'Anna', comments: [comment(1, 'Sharp.')] });
  await open(page);
  await section(page).getByRole('button', { name: 'Reply to Ben' }).click();
  await section(page).getByRole('textbox', { name: 'Reply to Ben' }).fill('Why?');
  await section(page).getByRole('button', { name: 'Post reply' }).click();
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  await page.getByRole('link', { name: 'Yes' }).click();
  await expect(page).toHaveURL(/#comment-1$/);
  await expect(section(page).getByRole('textbox', { name: 'Reply to Ben' })).toHaveValue('Why?');
  await expect(item(page, 'Sharp.')).toBeInViewport();
});

test('comments are shown as plain text and never stretch the page', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const bodies = ['<img src=x onerror="document.title=\'hacked\'">', 'w'.repeat(300), 'Fine 👍🏽 words', 'One\n\nTwo'];
  await startService(page, {
    comments: bodies.map((body, i) => comment(i + 1, body, { name: i ? 'Ben' : '<b>Eve</b>', likes: 9 - i })).concat([5, 6, 7, 8].map((id) => comment(id, 'w'.repeat(80), { parent: id === 5 ? 1 : id - 1 }))),
    top: { 'settled-story': { id: 1, name: '<b>Eve</b>', body: bodies[0]!, likes: 9 } },
  });
  await open(page);
  await expect(section(page).locator('.thread > li > .body')).toHaveText(bodies);
  await expect(section(page).locator('.who').first()).toContainText('<b>Eve</b>');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await page.goto('');
  await expect(page.locator('[data-top="settled-story"] .words')).toHaveText(bodies[0]!);
  await expect(page).not.toHaveTitle('hacked');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

test('a member can report a comment after confirming', async ({ page }) => {
  const service = await startService(page, { name: 'Anna', comments: [comment(1, 'Rude.'), comment(2, 'Debatable.')], cleared: [2] });
  await signedIn(page);
  await open(page);
  const [rude, debatable] = [item(page, 'Rude.'), item(page, 'Debatable.')];
  await rude.getByRole('button', { name: 'Report' }).click();
  await rude.getByRole('button', { name: 'Cancel' }).click();
  await expect(rude.getByRole('button', { name: 'Report' })).toBeFocused();
  expect(asked(service, 'report_comment')).toBe(0);
  await rude.getByRole('button', { name: 'Report' }).click();
  await rude.getByRole('button', { name: 'Yes, report it' }).click();
  await expect(section(page).getByText("Thanks. It's hidden until we look at it.")).toBeVisible();
  await expect(rude).toHaveCount(0);
  await debatable.getByRole('button', { name: 'Report' }).click();
  await debatable.getByRole('button', { name: 'Yes, report it' }).click();
  await expect(section(page).getByText("Thanks. We've already checked this comment, so it stays up.")).toBeVisible();
  await expect(debatable).toBeVisible();
});

test('people can delete only their own comments', async ({ page }) => {
  await startService(page, { name: 'Anna', comments: [comment(1, 'Theirs.'), comment(2, 'Mine.', { mine: true, name: 'Anna' })] });
  await signedIn(page);
  await open(page);
  await expect(item(page, 'Theirs.').getByRole('button', { name: 'Delete' })).toHaveCount(0);
  const mine = item(page, 'Mine.');
  await expect(mine.getByRole('button', { name: 'Report' })).toHaveCount(0);
  await mine.getByRole('button', { name: 'Delete' }).click();
  await mine.getByRole('button', { name: 'Yes, delete it' }).click();
  // The button that was pressed is gone, so focus moves to the message.
  await expect(section(page).getByText('Your comment is deleted.')).toBeFocused();
  await expect(mine).toHaveCount(0);
});

test('a comment that is gone or hidden keeps its place above its replies', async ({ page }) => {
  await startService(page, { comments: [
    comment(1, '', { name: null, body: null, status: 'removed' }), comment(2, 'A reply.', { parent: 1 }),
    comment(3, '', { name: null, body: null, status: 'hidden' }), comment(4, 'Another reply.', { parent: 3 }),
  ] });
  await open(page);
  await expect(section(page).getByText('Comment removed')).toBeVisible();
  await expect(section(page).getByText('Comment hidden until we look at it')).toBeVisible();
  await expect(section(page).locator('li li .body')).toHaveText(['Another reply.', 'A reply.']);
});

test('a link to one comment opens the thread there, however deep it is', async ({ page }) => {
  const many = Array.from({ length: 12 }, (_, i) => comment(i + 1, `Comment ${i + 1}.`, { likes: 20 - i }));
  const replies = Array.from({ length: 6 }, (_, i) => comment(30 + i, `Reply ${i}.`, { parent: 12 }));
  await startService(page, { comments: [...many.map((each) => (each.id === 12 ? { ...each, likes: 0 } : each)), ...replies.map((each) => ({ ...each })), ...Array.from({ length: 9 }, (_, i) => comment(50 + i, `More ${i}.`, { likes: 30 }))] });
  await page.goto(`${story}#comment-30`);
  await expect(item(page, 'Reply 0.')).toBeFocused();
  await expect(item(page, 'Reply 0.')).toBeInViewport();
});

test('if the service is down, the thread says so and can be tried again', async ({ page }) => {
  const service = await startService(page, { down: true, comments: [comment(1, 'Sharp.')] });
  await open(page);
  await expect(section(page).getByText("We can't reach the service right now.")).toBeVisible();
  await expect(page.locator('#stand-settled-story')).toContainText("We can't show votes right now");
  service.down = false;
  await section(page).getByRole('button', { name: 'Try again' }).click();
  await expect(section(page).locator('.body')).toHaveText(['Sharp.']);
});

test('historical figures have no comments, and the rules are linked', async ({ page }) => {
  await startService(page);
  await page.goto('people/james-madison/');
  await expect(page.locator('.discussion')).toHaveCount(0);
  await open(page);
  await section(page).getByRole('link', { name: 'comment rules' }).click();
  await expect(page.locator('h1')).toHaveText('Comment rules');
  expect(await page.locator('main li').count()).toBeLessThanOrEqual(6);
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`the thread has no accessibility problems in ${colorScheme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await startService(page, { name: 'Anna', sides: { 'settled-story': 1 }, totals: { 'settled-story': [5, 3, 2] }, comments: [
      comment(1, 'Sharp.', { likes: 3, liked: true, minds: 1 }), comment(2, 'Why?', { parent: 1, quote: 'first' }), comment(3, 'Mine.', { mine: true, name: 'Anna', status: 'waiting', quote: 'first' }),
    ] });
    await signedIn(page);
    await open(page);
    await item(page, 'Sharp.').locator('> .choices').getByRole('button', { name: 'Reply to Ben' }).click();
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.html}`))).toEqual([]);
  });
}
