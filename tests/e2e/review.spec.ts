import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { signedIn, startService, type Service } from './service.ts';

const queue: Service['queue'] = [
  { id: 1, story: 'settled-story', quote: 'zephyr', name: 'Ben', body: 'Hello <b>there</b>', reason: 'new' },
  { id: 2, story: 'settled-story', quote: null, name: 'Mallory', body: 'Buy my hats', reason: 'reported' },
  { id: 3, story: 'gone-story', quote: null, name: 'Mallory', body: 'More hats', reason: 'new' },
];

test('the owner sees what each comment is about and why it is here', async ({ page }) => {
  await startService(page, { name: 'Owner', canReview: true, queue });
  await signedIn(page);
  await page.goto('account/');
  await page.getByRole('link', { name: 'Review comments (3)' }).click();
  const first = page.locator('.item').first();
  await expect(first).toContainText('First comment from this member');
  await expect(first).toContainText('Hello <b>there</b>');
  await expect(first.getByRole('link', { name: 'Is this the settled sample?' })).toHaveAttribute('href', '/wisdom-reprinted/stories/settled-story/#comments-zephyr');
  await expect(first).toContainText('On a quote by James Madison');
  await expect(page.locator('.item').nth(1)).toContainText('Reported by a member');
  // A story that was taken down still shows, by its file name.
  await expect(page.locator('.item').nth(2)).toContainText('gone-story');
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test('the owner can approve, remove and block', async ({ page }) => {
  const service = await startService(page, { name: 'Owner', canReview: true, queue });
  await signedIn(page);
  await page.goto('review/');
  const decisions = () => service.calls.filter((call) => call.name === 'review_comment').map(({ args }) => [args.p_id, args.p_decision]);
  await page.locator('.item', { hasText: 'Hello' }).getByRole('button', { name: 'Approve' }).click();
  await expect(page.locator('.item')).toHaveCount(2);

  const hats = page.locator('.item', { hasText: 'Buy my hats' });
  await hats.getByRole('button', { name: 'Remove and block' }).click();
  expect(decisions()).toEqual([[1, 'approve']]);
  await hats.getByRole('button', { name: 'Yes, block Mallory' }).click();
  // Blocking also clears the person's other comments.
  await expect(page.getByText('Nothing to review.')).toBeVisible();
  expect(decisions()).toEqual([[1, 'approve'], [2, 'block']]);
});

test("a blocked member's other comments can be cleared at once", async ({ page }) => {
  const service = await startService(page, { name: 'Owner', canReview: true, queue: [
    { id: 4, story: 'settled-story', quote: null, name: 'Mallory', body: 'Old hats', reason: 'blocked' },
    { id: 5, story: 'settled-story', quote: null, name: 'Mallory', body: 'New hats', reason: 'blocked' },
  ] });
  await signedIn(page);
  await page.goto('review/');
  const first = page.locator('.item').first();
  await expect(first).toContainText('Hidden because you blocked this member');
  await first.getByRole('button', { name: 'Remove all from this member' }).click();
  await first.getByRole('button', { name: 'Yes, remove all from Mallory' }).click();
  await expect(page.getByText('Nothing to review.')).toBeVisible();
  expect(service.calls.find((call) => call.name === 'review_comment')!.args).toEqual({ p_id: 4, p_decision: 'block' });
});

test('a decision that could not be saved stays on the list', async ({ page }) => {
  const service = await startService(page, { name: 'Owner', canReview: true, queue });
  await signedIn(page);
  await page.goto('review/');
  await expect(page.locator('.item')).toHaveCount(3);
  service.down = true;
  await page.locator('.item').first().getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(page.getByText("We can't reach the service right now.")).toBeVisible();
  await expect(page.locator('.item')).toHaveCount(3);
});

test('nobody else can use the review page', async ({ page }) => {
  const service = await startService(page, { name: 'Anna', queue });
  await page.goto('review/');
  await expect(page.getByText("This page is only for the site's owner.")).toBeVisible();
  await page.goto('account/');
  await signedIn(page);
  await page.goto('review/');
  await expect(page.getByText("This page is only for the site's owner.")).toBeVisible();
  expect(service.calls.some((call) => call.name === 'review_queue')).toBe(false);
  await page.goto('account/');
  await expect(page.getByRole('heading', { name: 'Signed in as Anna' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Review comments/ })).toHaveCount(0);
});
