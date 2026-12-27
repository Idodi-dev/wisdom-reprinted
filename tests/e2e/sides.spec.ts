import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { signedIn, startService } from './service.ts';

const story = 'stories/settled-story/';
const stand = (page: Page, id = 'settled-story') => {
  const area = page.locator(`#stand-${id}`);
  return { area, side: (n: 1 | 2 | 3) => area.locator(`button[data-side="${n}"]`), tally: area.locator('.tally') };
};

test('a story shows where readers stand, and a member\'s vote moves it', async ({ page }) => {
  const service = await startService(page, { name: 'Anna', totals: { 'settled-story': [5, 3, 1] } });
  await signedIn(page);
  await page.goto(story);
  const { area, side, tally } = stand(page);
  await expect(tally).toHaveText('9 votes');
  await expect(side(1)).toHaveText(/Choose the first\s+56%/);
  await side(2).click();
  await expect(tally).toHaveText('10 votes');
  await expect(side(2)).toHaveText(/40%/);
  await expect(side(2)).toHaveAttribute('aria-pressed', 'true');
  // The reader learns right away whose words are on their side.
  await expect(area).toContainText('Quotes on your side: Madison and Voice, under "Another argument".');
  await expect(area.getByRole('link', { name: 'Another argument' })).toHaveAttribute('href', '/wisdom-reprinted/stories/settled-story/#side-2');
  await side(2).click();
  await expect(tally).toHaveText('9 votes');
  await expect(side(2)).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(() => service.sides).toEqual({});
});

test('"Say why" goes straight to the comment box, which knows the vote', async ({ page }) => {
  await startService(page, { name: 'Anna' });
  await signedIn(page);
  await page.goto(story);
  await stand(page).side(1).click();
  await stand(page).area.getByRole('button', { name: 'Say why' }).click();
  await expect(page.getByRole('textbox', { name: 'You voted "Choose the first". Why?' })).toBeFocused();
});

test('the vote choices are not the names over the quotes', async ({ page }) => {
  await startService(page);
  await page.goto(story);
  await expect(stand(page).area.locator('.name')).toHaveText(['Choose the first', 'Choose the second', 'Both have a point']);
  await expect(page.locator('.groups h3')).toHaveText(['One sample argument', 'Another argument']);
});

test('a visitor\'s side stays on their device until they join, then counts', async ({ page }) => {
  const service = await startService(page, { totals: { 'settled-story': [1, 0, 0] } });
  await page.goto(story);
  await stand(page).side(3).click();
  await expect(stand(page).area).toContainText('Your vote is saved on this device.');
  await expect(stand(page).tally).toHaveText('1 vote');
  expect(service.calls.some(({ name }) => name === 'pick_side')).toBe(false);
  await page.reload();
  await expect(stand(page).side(3)).toHaveAttribute('aria-pressed', 'true');

  await stand(page).area.getByRole('link', { name: 'Sign in' }).click();
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  await page.getByRole('link', { name: 'Yes' }).click();
  await page.getByLabel('Public name').fill('Anna');
  await page.getByLabel("I'm 13 or older").check();
  await page.getByRole('button', { name: 'Join' }).click();
  await expect(page).toHaveURL(/stories\/settled-story\/#stand-settled-story$/);
  await expect(stand(page).tally).toHaveText('2 votes');
  await expect(stand(page).side(3)).toHaveAttribute('aria-pressed', 'true');
  expect(service.sides).toEqual({ 'settled-story': 3 });
  expect(await page.evaluate(() => localStorage.getItem('wisdom-sides'))).toBeNull();
});

test('a vote that could not be saved goes back and says so', async ({ page }) => {
  await startService(page, { name: 'Anna', sides: { 'settled-story': 1 }, failing: ['pick_side'] });
  await signedIn(page);
  await page.goto(story);
  const { area, side } = stand(page);
  await expect(side(1)).toHaveAttribute('aria-pressed', 'true');
  await side(2).click();
  await expect(area.getByRole('alert')).toContainText("Your vote wasn't saved.");
  await expect(side(1)).toHaveAttribute('aria-pressed', 'true');
});

test('the front page shows every bar, the talk and the best liked comment with one request', async ({ page }) => {
  const service = await startService(page, { totals: { 'settled-story': [3, 1, 0] }, top: { 'settled-story': { id: 7, name: 'Ben', body: 'Printed on the front page.', likes: 4 } } });
  await page.goto('');
  const card = page.locator('article', { hasText: 'settled sample' });
  await expect(card.locator('.tally')).toHaveText('4 votes');
  await expect(card.locator('.ends')).toContainText('Choose the first 75%');
  await expect(card.getByText('liked by 4 readers')).toBeVisible();
  await expect(card.getByRole('link', { name: 'Printed on the front page.' })).toHaveAttribute('href', '/wisdom-reprinted/stories/settled-story/#comment-7');
  await expect(card.getByRole('link', { name: 'Start the discussion' })).toBeVisible();
  // A story nobody has liked a comment on shows no empty box.
  await expect(page.locator('[data-top="developing-story"]')).toBeHidden();
  expect(service.calls.filter(({ name }) => name === 'story_pulse')).toHaveLength(1);
});

test('your side needs enough votes before it names anyone', async ({ page }) => {
  await startService(page);
  await page.goto('your-side/');
  const answer = page.locator('.answer');
  await expect(answer).toHaveText('Vote on 3 stories below to see whose words back you up.');
  await stand(page, 'settled-story').side(1).click();
  await expect(answer).toHaveText('Vote on 2 more stories below to see whose words back you up.');
  await expect(page.locator('.people li:visible')).toHaveCount(0);
  await expect(page.locator('.steps .done')).toHaveCount(1);
});

test('a member sees what their comments did and who answered', async ({ page }) => {
  await startService(page, { name: 'Anna', replies: [{ id: 9, story: 'settled-story', name: 'Ben', body: 'I disagree.' }] });
  await signedIn(page);
  await page.goto('your-side/');
  const record = page.getByRole('region', { name: 'What your comments did' });
  await expect(record.locator('[data-count="likes"]')).toHaveText('12');
  await expect(record.locator('[data-count="minds"]')).toHaveText('2');
  await expect(record.getByRole('link', { name: 'Ben: I disagree.' })).toHaveAttribute('href', '/wisdom-reprinted/stories/settled-story/#comment-9');
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`voting has no accessibility problems in ${colorScheme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await startService(page, { totals: { 'settled-story': [3, 1, 1], 'developing-story': [1, 4, 2] }, top: { 'settled-story': { id: 7, name: 'Ben', body: 'Good.', likes: 4 } } });
    for (const [path, id] of [['', 'developing-story'], ['your-side/', 'settled-story']] as const) {
      await page.goto(path);
      await stand(page, id).side(1).click();
      await expect(stand(page, id).area.locator('.next')).toBeVisible();
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.html}`))).toEqual([]);
    }
  });
}
