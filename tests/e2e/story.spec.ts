import { expect, test } from '@playwright/test';

const story = 'stories/settled-story/';
const passage = '#r-first details.passage';

test('passages start closed', async ({ page }) => {
  await page.goto(story);
  await expect(page.locator('details.passage')).toHaveCount(3);
  await expect(page.locator('details.passage[open]')).toHaveCount(0);
});

test('a passage opens by keyboard and leaves the others closed', async ({ page }) => {
  await page.goto(story);
  await page.locator(`${passage} summary`).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('details.passage[open]')).toHaveCount(1);
  await expect(page.locator(`${passage} mark`)).toHaveText('The key sentence sits in the middle—right here.');
  await expect(page.locator(`${passage} summary`)).toHaveText('Close passage', { useInnerText: true });
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });
  test('a passage still opens', async ({ page }) => {
    await page.goto(story);
    await page.locator(`${passage} summary`).click();
    await expect(page.locator(`${passage} mark`)).toBeVisible();
  });
});

test('a shared link opens its passage', async ({ page }) => {
  await page.goto(`${story}#r-zephyr`);
  await expect(page.locator('#r-zephyr details.passage')).toHaveAttribute('open', '');
  await expect(page.locator('details.passage[open]')).toHaveCount(1);
  await expect(page.locator('#r-zephyr')).toBeInViewport();
});

test('the out-of-date notice needs no rebuild', async ({ page }) => {
  const notice = page.getByText('may be out of date');
  await page.clock.setFixedTime(new Date('2026-12-20T12:00:00Z'));
  await page.goto('stories/developing-story/');
  await expect(notice).toBeHidden();
  await page.clock.setFixedTime(new Date('2027-01-20T12:00:00Z'));
  await page.goto('stories/developing-story/');
  await expect(notice).toBeVisible();
  await page.goto(story);
  await expect(notice).toBeHidden();
});

test('the full document opens in a new tab, highlighted, with a way back', async ({ page, context }) => {
  await page.goto(story);
  const [tab] = await Promise.all([
    context.waitForEvent('page'),
    page.locator('#r-zephyr').getByRole('link', { name: 'Read the full document (opens in a new tab)' }).click(),
  ]);
  await expect(tab).toHaveURL(/documents\/sample-paper\/\?story=settled-story#q-zephyr$/);
  await expect(tab.locator('mark#q-zephyr')).toBeInViewport();
  // The way back stays in reach even when the quote is far down a long document.
  const back = tab.getByRole('link', { name: /^Back to the story/ });
  await expect(back).toHaveCount(1);
  await expect(back).toBeInViewport();
  await back.click();
  await expect(tab).toHaveURL(/stories\/settled-story\/#r-zephyr$/);
  await expect(tab.locator('#r-zephyr')).toBeInViewport();
  await expect(page).toHaveURL(/stories\/settled-story\/$/);
});

test('a document opened directly links to every story that quotes it', async ({ page }) => {
  await page.goto('documents/sample-paper/');
  await expect(page.getByRole('link', { name: /^Back to the story/ })).toHaveCount(2);
});

test('every outside link opens in a new tab and says so', async ({ page }) => {
  for (const path of [story, 'documents/sample-paper/', 'people/modern-voice/']) {
    await page.goto(path);
    const outside = page.locator('main a[href^="https://"]');
    expect(await outside.count()).toBeGreaterThan(0);
    for (const link of await outside.all()) {
      await expect(link).toHaveAttribute('target', '_blank');
      await expect(link).toHaveAccessibleName(/\(opens in a new tab\)$/);
    }
  }
});

test('the page explains why old quotes answer a new story', async ({ page }) => {
  await page.goto(story);
  await expect(page.getByRole('heading', { name: 'The past weighs in' })).toBeVisible();
  await expect(page.getByText('They were not talking about this news')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'What happened' })).toBeVisible();
  const reply = page.locator('#r-first');
  await expect(reply.getByRole('heading')).toHaveText(['James Madison', 'Why it matters today', 'What was happening then']);
});

test('overlapping quotes are both reachable and no text repeats', async ({ page }) => {
  await page.goto('documents/sample-paper/#q-overlap');
  await expect(page.locator('#q-overlap')).toBeInViewport();
  const text = await page.locator('.document-text').innerText();
  expect(text.match(/A last sentence follows it\./g)).toHaveLength(1);
});

test('a copyrighted quote has no passage and links to an authorized copy', async ({ page }) => {
  await page.goto(story);
  const reply = page.locator('#r-protected');
  await expect(reply.locator('details.passage')).toHaveCount(0);
  await expect(reply.getByRole('link', { name: /^Read the full document/ })).toHaveAttribute('href', 'https://example.com/speech');
  await expect(reply.locator('blockquote')).toContainText('...a short protected excerpt');
});

test('the home page lists stories, newest first', async ({ page }) => {
  await page.goto('');
  await expect(page.locator('main article h2')).toHaveText(['Is this the developing sample?', 'Is this the settled sample?']);
  await page.getByRole('link', { name: 'Is this the settled sample?' }).click();
  await expect(page.locator('h1')).toHaveText('Is this the settled sample?');
});

test('the light and dark choice is remembered', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('');
  const background = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const light = await background();
  await page.getByRole('button', { name: 'Use dark colors' }).click();
  expect(await background()).not.toBe(light);
  await page.reload();
  expect(await background()).not.toBe(light);
  await expect(page.getByRole('button', { name: 'Use light colors' })).toBeVisible();
});

test('a divider stands between two opposing sides', async ({ page }) => {
  await page.goto(story);
  const sides = page.locator('.sides > section');
  const divider = page.locator('.divider');
  await expect(divider).toHaveCount(1);
  await expect(divider).toHaveText('vs.');

  await page.setViewportSize({ width: 1280, height: 900 });
  let [left, line, right] = await Promise.all([sides.nth(0).boundingBox(), divider.boundingBox(), sides.nth(1).boundingBox()]);
  expect(line!.x).toBeGreaterThan(left!.x + left!.width);
  expect(line!.x + line!.width).toBeLessThan(right!.x);
  expect(line!.height).toBeCloseTo(Math.max(left!.height, right!.height), 0);

  await page.setViewportSize({ width: 390, height: 844 });
  [left, line, right] = await Promise.all([sides.nth(0).boundingBox(), divider.boundingBox(), sides.nth(1).boundingBox()]);
  expect(line!.y).toBeGreaterThan(left!.y + left!.height);
  expect(line!.y + line!.height).toBeLessThan(right!.y);
  expect(line!.width).toBeCloseTo(left!.width, 0);
});

test('the parts of a story stay in reach while reading', async ({ page }) => {
  await page.goto(story);
  const parts = page.getByRole('navigation', { name: 'Parts of this story' }).getByRole('link');
  await expect(parts).toHaveText(['The story', /^Discussion/, 'The past weighs in (4)']);
  await parts.nth(2).click();
  await expect(page.getByRole('heading', { name: 'The past weighs in' })).toBeInViewport();
  await expect(parts.nth(1)).toBeInViewport();
  await parts.nth(1).click();
  await expect(page.getByRole('heading', { name: 'Discussion' })).toBeInViewport();
});

test('the timeline leads from each year to its quote', async ({ page }) => {
  await page.goto(story);
  const years = page.getByRole('navigation', { name: 'Quotes by year' }).getByRole('link');
  await expect(years).toHaveCount(5);
  await years.first().click();
  await expect(page.locator('.reply:target')).toBeInViewport();
});

test('the discussion comes before the quotes', async ({ page }) => {
  await page.goto(story);
  const top = async (name: string) => (await page.getByRole('heading', { name, exact: true }).boundingBox())!.y;
  expect(await top('The story')).toBeLessThan(await top('Discussion'));
  expect(await top('Discussion')).toBeLessThan(await top('The past weighs in'));
});

test('a story ends with other stories to read', async ({ page }) => {
  await page.goto(story);
  const more = page.getByRole('region', { name: 'More stories' });
  await expect(more.getByRole('link')).toHaveText(['Is this the developing sample?']);
});

test('a story page highlights its topic without claiming to be that page', async ({ page }) => {
  await page.goto(story);
  const topics = page.getByRole('navigation', { name: 'Topics' });
  await expect(topics.locator('[aria-current]')).toHaveText(['Executive Power']);
  await expect(topics.locator('[aria-current]')).toHaveAttribute('aria-current', 'true');
});

test('official sources come first and are easy to tap', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto(story);
  const links = page.locator('.sources a');
  await expect(links).toHaveText([/^Sample court/, /^Sample news/]);
  for (const link of await links.all()) expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(24);
});

test('only borrowed words get a label', async ({ page }) => {
  await page.goto(story);
  await expect(page.getByText('Own words')).toHaveCount(0);
});

test('the summary under a headline is not centered', async ({ page }) => {
  await page.goto(story);
  await expect(page.locator('.cover h1')).toHaveCSS('text-align', 'center');
  await expect(page.locator('.lead')).toHaveCSS('text-align', 'start');
});

test('the color switch is a moon by day and a sun by night', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('');
  const [moon, sun] = [page.locator('.theme .moon'), page.locator('.theme .sun')];
  await expect(moon).toBeVisible();
  await expect(sun).toBeHidden();
  await page.getByRole('button', { name: 'Use dark colors' }).click();
  await expect(sun).toBeVisible();
  await expect(moon).toBeHidden();
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.getByRole('button', { name: 'Use light colors' }).click();
  await expect(moon).toBeVisible();
  await expect(sun).toBeHidden();
});

test('the top of the page stays small on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto(story);
  expect((await page.getByRole('button', { name: 'Use dark colors' }).boundingBox())!.height).toBeLessThan(45);
  const rows = await page.getByRole('navigation', { name: 'Topics' }).getByRole('link').evaluateAll((links) => new Set(links.map((a) => a.getBoundingClientRect().top)).size);
  expect(rows).toBeLessThanOrEqual(2);
  expect((await page.getByRole('main').boundingBox())!.y).toBeLessThan(190);
});

test('each side leads with the quote readers say fits best, and the sides stay put', async ({ page }) => {
  await page.goto('stories/developing-story/');
  await expect(page.locator('#side-1 .reply').first()).toHaveAttribute('id', 'r-zephyr');
  await expect(page.locator('.groups h3')).toHaveText(['One sample argument', 'Another argument']);
  await page.goto('');
  await expect(page.locator('article', { hasText: 'developing sample' }).locator('figcaption').first()).toContainText('James Madison');
  // Nine votes are too few to move a quote.
  await page.goto('stories/settled-story/');
  await expect(page.locator('#side-1 .reply').first()).toHaveAttribute('id', 'r-first');
});
