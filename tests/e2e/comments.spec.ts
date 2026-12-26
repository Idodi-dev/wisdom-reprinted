import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { comment, signedIn, startService } from './service.ts';

const story = 'stories/settled-story/';
const section = (page: Page) => page.locator('#comments-first');
/** Go down to the first quote's comments and open them. */
const open = async (page: Page) => {
  await page.goto(story);
  await section(page).locator('> summary').click();
};
const asked = (service: { calls: { name: string }[] }, name: string) => service.calls.filter((call) => call.name === name).length;

test('comments stay closed, with a count, and load only when opened', async ({ page }) => {
  const service = await startService(page, { comments: [comment(1, 'Sharp.'), comment(2, 'Not sure.'), comment(3, 'About it all.', { quote: null })] });
  await page.goto(story);
  await section(page).scrollIntoViewIfNeeded();
  await expect(section(page).locator('> summary')).toHaveText('Comments (2)');
  await expect(page.locator('#comments > summary')).toHaveText('Comments on this story (1)');
  await expect(page.locator('#comments-zephyr > summary')).toHaveText('Comments');
  expect(asked(service, 'list_comments')).toBe(0);

  await section(page).locator('> summary').click();
  await expect(section(page).locator('.body')).toHaveText(['Sharp.', 'Not sure.']);
  await expect(section(page).locator('.who').first()).toContainText('Ben');
  await expect(section(page).locator('time').first()).toHaveText('December 20, 2026');
  await page.locator('#comments > summary').click();
  await expect(page.locator('#comments .body')).toHaveText(['About it all.']);
  expect(asked(service, 'comment_counts')).toBe(1);
});

test('a first comment waits for review, and says so', async ({ page }) => {
  const service = await startService(page, { name: 'Anna', comments: [comment(1, 'Sharp.')] });
  await signedIn(page);
  await open(page);
  await section(page).getByLabel('Add a comment').fill('Hamilton said the same.');
  await section(page).getByRole('button', { name: 'Post' }).click();
  await expect(section(page).getByText("We check each member's first comment before others can see it.")).toBeVisible();
  const mine = section(page).locator('li', { hasText: 'Hamilton said the same.' });
  await expect(mine).toBeFocused();
  await expect(mine).toContainText('Only you can see this until we review it.');
  await expect(section(page).getByLabel('Add a comment')).toHaveValue('');
  expect(service.calls.find((call) => call.name === 'add_comment')!.args).toEqual({ p_story: 'settled-story', p_quote: 'first', p_parent: null, p_body: 'Hamilton said the same.' });
});

test('a regular member can post and reply', async ({ page }) => {
  await startService(page, { name: 'Anna', approved: true, comments: [comment(1, 'Sharp.')] });
  await signedIn(page);
  await open(page);
  await section(page).getByRole('button', { name: 'Reply to Ben' }).click();
  await expect(section(page).getByRole('textbox', { name: 'Reply to Ben' })).toBeFocused();
  await section(page).getByRole('textbox', { name: 'Reply to Ben' }).fill('Why?');
  await section(page).getByRole('button', { name: 'Post reply' }).click();
  const reply = section(page).locator('li li', { hasText: 'Why?' });
  await expect(reply).toBeFocused();
  // Replies go one level deep.
  await expect(reply.getByRole('button', { name: /^Reply/ })).toHaveCount(0);
  await expect(section(page).locator('> summary')).toHaveText('Comments (2)');
});

test('a comment that could not be sent stays in the box', async ({ page }) => {
  const service = await startService(page, { name: 'Anna', approved: true });
  await signedIn(page);
  await open(page);
  await section(page).getByLabel('Add a comment').fill('Keep me.');
  service.down = true;
  await section(page).getByRole('button', { name: 'Post' }).click();
  await expect(section(page).getByText("We can't reach the service right now.")).toBeVisible();
  await expect(section(page).getByLabel('Add a comment')).toHaveValue('Keep me.');
  service.down = false;
  // A second press while the first is on its way must not post twice.
  service.delay = 300;
  await section(page).getByRole('button', { name: 'Post' }).dblclick();
  await expect(section(page).locator('.body')).toHaveText(['Keep me.']);
  expect(asked(service, 'add_comment')).toBe(1);
});

test('a signed-out reader is sent to sign in and brought back to the same comments', async ({ page }) => {
  const service = await startService(page, { comments: [comment(1, 'Sharp.')] });
  await open(page);
  await expect(section(page).getByRole('textbox')).toHaveCount(0);
  await expect(section(page).getByRole('button', { name: /Reply|Report/ })).toHaveCount(0);
  await section(page).getByRole('link', { name: 'Sign in to comment' }).click();
  service.name = 'Anna';
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  await page.getByRole('link', { name: 'Yes' }).click();
  await expect(page).toHaveURL(/stories\/settled-story\/#comments-first$/);
  await expect(section(page).getByLabel('Add a comment')).toBeVisible();
  await expect(section(page)).toBeInViewport();
  await expect(page.locator('#r-first details.passage')).not.toHaveAttribute('open', '');
  // Going to the account page later doesn't send them back again.
  await page.goto('account/');
  await expect(page.getByRole('heading', { name: 'Signed in as Anna' })).toBeVisible();
});

test('someone without a public name keeps their words while they choose one', async ({ page }) => {
  await startService(page);
  await signedIn(page);
  await open(page);
  await section(page).getByLabel('Add a comment').fill('Hold this thought.');
  await section(page).getByRole('button', { name: 'Post' }).click();
  await section(page).getByRole('link', { name: 'Choose a public name' }).click();
  await page.getByLabel('Public name').fill('Anna');
  await page.getByLabel("I'm 13 or older").check();
  await page.getByRole('button', { name: 'Join' }).click();
  await expect(page).toHaveURL(/#comments-first$/);
  await expect(section(page).getByLabel('Add a comment')).toHaveValue('Hold this thought.');
});

test('comments are shown as plain text and never stretch the page', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const bodies = ['<img src=x onerror="document.title=\'hacked\'">', 'w'.repeat(300), 'Fine 👍🏽 words', 'One\n\nTwo'];
  await startService(page, { comments: bodies.map((body, i) => comment(i + 1, body, { name: i ? 'Ben' : '<b>Eve</b>' })) });
  await open(page);
  await expect(section(page).locator('.body')).toHaveText(bodies);
  await expect(section(page).locator('.who').first()).toContainText('<b>Eve</b>');
  await expect(page).not.toHaveTitle('hacked');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

test('a member can report a comment after confirming', async ({ page }) => {
  const service = await startService(page, { name: 'Anna', comments: [comment(1, 'Rude.'), comment(2, 'Debatable.')], cleared: [2] });
  await signedIn(page);
  await open(page);
  const [rude, debatable] = [section(page).locator('li', { hasText: 'Rude.' }), section(page).locator('li', { hasText: 'Debatable.' })];
  await rude.getByRole('button', { name: 'Report' }).click();
  await rude.getByRole('button', { name: 'Cancel' }).click();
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
  await expect(section(page).locator('li', { hasText: 'Theirs.' }).getByRole('button', { name: 'Delete' })).toHaveCount(0);
  const mine = section(page).locator('li', { hasText: 'Mine.' });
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
  await expect(section(page).locator('li li .body')).toHaveText(['A reply.', 'Another reply.']);
});

test('if the service is down, opening comments says so and can be tried again', async ({ page }) => {
  const service = await startService(page, { down: true, comments: [comment(1, 'Sharp.')] });
  await open(page);
  await expect(section(page).getByText("We can't reach the service right now.")).toBeVisible();
  service.down = false;
  await section(page).getByRole('button', { name: 'Try again' }).click();
  await expect(section(page).locator('.body')).toHaveText(['Sharp.']);
});

test('historical figures have no comments, and the rules are linked', async ({ page }) => {
  await startService(page, { name: 'Anna' });
  await signedIn(page);
  await page.goto('people/james-madison/');
  await expect(page.locator('.comments')).toHaveCount(0);
  await open(page);
  await section(page).getByRole('link', { name: 'comment rules' }).click();
  await expect(page.locator('h1')).toHaveText('Comment rules');
  expect(await page.locator('main li').count()).toBeLessThanOrEqual(6);
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`open comments have no accessibility problems in ${colorScheme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await startService(page, { name: 'Anna', comments: [comment(1, 'Sharp.'), comment(2, 'Why?', { parent: 1 }), comment(3, 'Mine.', { mine: true, name: 'Anna', status: 'waiting' })] });
    await signedIn(page);
    await open(page);
    await section(page).getByRole('button', { name: 'Reply to Ben' }).click();
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.html}`))).toEqual([]);
  });
}
