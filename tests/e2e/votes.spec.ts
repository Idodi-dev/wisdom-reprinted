import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { signedIn, startService } from './service.ts';

const story = 'stories/settled-story/';
/** One quote always has a vote here, so a test can see when the scores have arrived. */
const loaded = (page: Page) => expect(vote(page, 'protected').score).toHaveText('1 of 1 reader says yes');
/** Open the story and move down to the quotes, because scores load only when a reader gets near them. */
const openQuotes = async (page: Page) => {
  await page.goto(story);
  await page.locator('.fit').first().scrollIntoViewIfNeeded();
};
const vote = (page: Page, quote = 'first') => {
  const area = page.locator(`#r-${quote} .fit`);
  return {
    area,
    fits: area.getByRole('button', { name: 'Yes', exact: true }),
    doesNot: area.getByRole('button', { name: 'No', exact: true }),
    score: area.locator('.score'),
  };
};

test('every quote asks whether it is relevant, and shows what readers say once somebody has', async ({ page }) => {
  await startService(page, { scores: { first: [41, 52], zephyr: [1, 1] } });
  await openQuotes(page);
  await expect(page.getByText('Relevant?')).toHaveCount(4);
  await expect(vote(page).score).toHaveText('41 of 52 readers say yes');
  await expect(vote(page, 'zephyr').score).toHaveText('1 of 1 reader says yes');
  await expect(vote(page, 'overlap').score).toBeEmpty();
});

test('a member can vote, change it and take it back, and the quotes stay where they are', async ({ page }) => {
  const service = await startService(page, { name: 'Anna', scores: { first: [2, 12], zephyr: [30, 30] } });
  await signedIn(page);
  await openQuotes(page);
  const { fits, doesNot, score } = vote(page);
  await expect(score).toHaveText('2 of 12 readers say yes');
  const order = await page.locator('.reply').evaluateAll((all) => all.map((reply) => reply.id));

  await doesNot.click();
  await expect(score).toHaveText('2 of 13 readers say yes');
  await expect(doesNot).toHaveAttribute('aria-pressed', 'true');
  await fits.click();
  await expect(score).toHaveText('3 of 13 readers say yes');
  await expect(fits).toHaveAttribute('aria-pressed', 'true');
  await expect(doesNot).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(() => service.mine).toEqual({ first: true });

  await page.reload();
  await page.locator('.fit').first().scrollIntoViewIfNeeded();
  await expect(fits).toHaveAttribute('aria-pressed', 'true');
  await fits.click();
  await expect(score).toHaveText('2 of 12 readers say yes');
  await expect(fits).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(() => service.mine).toEqual({});
  expect(await page.locator('.reply').evaluateAll((all) => all.map((reply) => reply.id))).toEqual(order);
});

test('quick presses are sent one at a time, and the last one wins', async ({ page }) => {
  const service = await startService(page, { name: 'Anna', scores: { protected: [1, 1] } });
  await signedIn(page);
  await openQuotes(page);
  const { fits, doesNot, score } = vote(page);
  await loaded(page);
  service.delay = 300;
  await fits.click();
  await doesNot.click();
  await fits.click();
  await doesNot.click();
  await expect.poll(() => service.mine).toEqual({ first: false });
  await expect(score).toHaveText('0 of 1 reader says yes');
  await expect(doesNot).toHaveAttribute('aria-pressed', 'true');
  // The first press goes out at once. The rest become one request.
  expect(service.calls.filter((call) => call.name === 'cast_vote').map((call) => call.args.p_fits)).toEqual([true, false]);
});

test('a press before the scores arrive is not lost', async ({ page }) => {
  const service = await startService(page, { name: 'Anna', delay: 700, scores: { first: [4, 5] } });
  await signedIn(page);
  await openQuotes(page);
  await vote(page).fits.click();
  await expect.poll(() => service.mine).toEqual({ first: true });
  await expect(vote(page).score).toHaveText('5 of 6 readers say yes');
  await expect(vote(page).fits).toHaveAttribute('aria-pressed', 'true');
});

test('an early press that fails still shows the real score', async ({ page }) => {
  const service = await startService(page, { name: undefined, delay: 700, scores: { first: [4, 5] } });
  await signedIn(page);
  await page.route('**/rpc/cast_vote', (route) => route.fulfill({ status: 503, headers: { 'access-control-allow-origin': '*' }, body: '' }));
  await openQuotes(page);
  await vote(page).fits.click();
  await expect(vote(page).area).toContainText("Your vote wasn't saved.");
  await expect(vote(page).score).toHaveText('4 of 5 readers say yes');
  expect(service.mine).toEqual({});
});

test('if the service is down, the story reads as usual and the page says voting is off', async ({ page }) => {
  await startService(page, { down: true });
  await openQuotes(page);
  await expect(vote(page).area).toContainText("Voting isn't available right now.");
  await expect(vote(page).fits).toBeHidden();
  await expect(page.locator('.reply blockquote')).toHaveCount(4);
});

test('a vote that could not be saved is not shown as counted', async ({ page }) => {
  const service = await startService(page, { name: 'Anna', scores: { first: [4, 5] } });
  await signedIn(page);
  await openQuotes(page);
  const { area, fits, score } = vote(page);
  await expect(score).toHaveText('4 of 5 readers say yes');
  service.down = true;
  await fits.click();
  await expect(area).toContainText("Your vote wasn't saved.");
  await expect(fits).toHaveAttribute('aria-pressed', 'false');
  service.down = false;
  await fits.click();
  await expect(score).toHaveText('5 of 6 readers say yes');
  await expect(area).not.toContainText("wasn't saved");
});

test('a signed-out reader who votes is sent to sign in, and nothing is counted yet', async ({ page }) => {
  const service = await startService(page, { scores: { protected: [1, 1] } });
  const scripts: string[] = [];
  page.on('response', async (response) => {
    if (response.request().resourceType() === 'script') scripts.push(await response.text().catch(() => ''));
  });
  await openQuotes(page);
  await loaded(page);
  // The sign-in library is large, so readers who never sign in should not download it.
  expect(scripts.length).toBeGreaterThan(0);
  expect(scripts.filter((script) => /gotrue/i.test(script))).toEqual([]);

  await vote(page).fits.click();
  await expect(page).toHaveURL(/\/account\/$/);
  expect(service.calls.filter((call) => call.name === 'cast_vote')).toEqual([]);
  const waiting = await page.evaluate(() => JSON.parse(sessionStorage.getItem('wisdom-pending-vote')!));
  expect(waiting).toEqual({ story: 'settled-story', quote: 'first', fits: true, returnTo: '/wisdom-reprinted/stories/settled-story/#r-first' });
});

test('someone who has not chosen a name yet is sent to do that', async ({ page }) => {
  await startService(page, { scores: { protected: [1, 1] } });
  await signedIn(page);
  await openQuotes(page);
  await loaded(page);
  await vote(page).doesNot.click();
  await expect(page).toHaveURL(/\/account\/$/);
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`the vote buttons are easy to press and read on a phone in ${colorScheme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.setViewportSize({ width: 360, height: 740 });
    await startService(page, { name: 'Anna', scores: { first: [41, 52] }, mine: { first: true } });
    await signedIn(page);
    await openQuotes(page);
    await expect(vote(page).fits).toHaveAttribute('aria-pressed', 'true');
    for (const button of [vote(page).fits, vote(page).doesNot]) {
      expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    expect((await new AxeBuilder({ page }).include('.fit').analyze()).violations).toEqual([]);
  });
}

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });
  test('no vote area shows', async ({ page }) => {
    await page.goto(story);
    await expect(page.locator('.reply blockquote')).toHaveCount(4);
    await expect(page.getByText('Relevant?').first()).toBeHidden();
  });
});

test('if the service is down, a member whose sign-in has run out is told so without a long wait', async ({ page }) => {
  await startService(page, { name: 'Anna', down: true });
  await signedIn(page, { expired: true });
  await openQuotes(page);
  await expect(page.locator('.fit').first()).toContainText("Voting isn't available right now.", { timeout: 11_000 });
});
