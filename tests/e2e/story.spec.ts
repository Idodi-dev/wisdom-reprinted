import { expect, test, type Locator } from '@playwright/test';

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

test('an opened passage leads to its document and has a link to share', async ({ page }) => {
  await page.goto(story);
  const reply = page.locator('#r-first');
  const [document, share] = [reply.getByRole('link', { name: /^Read the full document/ }), reply.getByRole('link', { name: 'Link to this quote' })];
  await expect(document).toBeHidden();
  await expect(share).toBeHidden();
  await reply.locator('summary').click();
  await expect(document).toBeVisible();
  await expect(share).toHaveAttribute('href', '#r-first');
});

test('the full document opens in a new tab, highlighted, with a way back', async ({ page, context }) => {
  await page.goto(story);
  await page.locator('#r-zephyr summary').click();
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
    await page.locator('details').evaluateAll((all) => { for (const fold of all) (fold as HTMLDetailsElement).open = true; });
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
  await expect(page.getByRole('heading', { name: 'Quotes from history' })).toBeVisible();
  await expect(page.getByText('were not talking about this news')).toBeVisible();
  await expect(page.getByRole('main').getByText('word for word')).toBeVisible();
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
  await page.getByRole('button', { name: 'Switch to dark mode' }).click();
  expect(await background()).not.toBe(light);
  await page.reload();
  expect(await background()).not.toBe(light);
  await expect(page.getByRole('button', { name: 'Switch to light mode' })).toBeVisible();
});

test('the two sides face each other on a computer and take turns on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(story);
  await expect(page.getByRole('heading', { name: 'One sample argument vs. Another argument' })).toBeVisible();
  const replies = page.locator('.reply');
  const boxes = async () => (await Promise.all((await replies.all()).map((reply) => reply.boundingBox()))).map((box) => box!);
  expect(await replies.evaluateAll((all) => all.map((reply) => reply.id))).toEqual(['r-first', 'r-overlap', 'r-zephyr', 'r-protected']);
  let [one, two, three] = await boxes();
  expect(two!.x).toBeGreaterThan(one!.x + one!.width);
  expect(two!.y).toBeCloseTo(one!.y, 0);
  expect(three!.x).toBeCloseTo(one!.x, 0);

  await page.setViewportSize({ width: 390, height: 844 });
  [one, two, three] = await boxes();
  expect(two!.y).toBeGreaterThan(one!.y + one!.height);
  expect(three!.y).toBeGreaterThan(two!.y + two!.height);
  // With the columns gone, each quote says which side it is on.
  const sides = page.locator('.reply .side');
  await expect(sides).toHaveText(['One sample argument', 'Another argument', 'One sample argument', 'Another argument']);
  expect((await sides.first().boundingBox())!.width).toBeGreaterThan(200);
});

test('the parts of a story stay in reach while reading', async ({ page }) => {
  await page.goto(story);
  const parts = page.getByRole('navigation', { name: 'Parts of this story' }).getByRole('link');
  await expect(parts).toHaveText(['The story', 'Quotes (4)', /^Discussion/]);
  await parts.nth(1).click();
  await expect(page.getByRole('heading', { name: 'Quotes from history' })).toBeInViewport();
  await expect(parts.nth(2)).toBeInViewport();
  await parts.nth(2).click();
  await expect(page.getByRole('heading', { name: 'Discussion' })).toBeInViewport();
});

test('the timeline leads from each year to its quote', async ({ page }) => {
  await page.goto(story);
  const years = page.getByRole('navigation', { name: 'Quotes by year' }).getByRole('link');
  await expect(years).toHaveCount(5);
  await years.first().click();
  await expect(page.locator('.reply:target')).toBeInViewport();
});

test('the quotes come before the discussion, with a vote in between', async ({ page }) => {
  await page.goto(story);
  const names = ['The story', 'Quotes from history', 'What do you think now?', 'Discussion', 'More stories'];
  const tops = await Promise.all(names.map(async (name) => (await page.getByRole('heading', { name, exact: true }).boundingBox())!.y));
  expect(tops).toEqual([...tops].sort((a, b) => a - b));
});

test('a reader on a computer can read the summary and vote without scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(story);
  await expect(page.locator('.lead')).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('button', { name: 'Both have a point' }).first()).toBeInViewport({ ratio: 1 });
});

test('the summary, the story and the discussion line up on a computer', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(story);
  const left = async (part: Locator) => Math.round((await part.boundingBox())!.x);
  const summary = await left(page.locator('.lead'));
  expect(await left(page.getByRole('heading', { name: 'The story' }))).toBe(summary);
  expect(await left(page.getByRole('heading', { name: 'Discussion' }))).toBe(summary);
  expect(await left(page.locator('.discussion .write'))).toBe(await left(page.getByRole('heading', { name: 'What happened' })));
});

test('the top says when the story happened, when it was checked and what changed last', async ({ page }) => {
  const [top, changed] = [page.locator('.cover .dateline'), page.locator('.changed')];
  await page.clock.setFixedTime(new Date('2026-12-11T12:00:00'));
  await page.goto('stories/developing-story/');
  await expect(top).toHaveText(/^\s*AI\s*December 1, 2026\s*Checked yesterday\s*$/);
  await expect(changed).toHaveText('Updated yesterday. Sample update.');
  await page.clock.setFixedTime(new Date('2027-01-20T12:00:00'));
  await page.goto('stories/developing-story/');
  await expect(top).toContainText('Checked December 10, 2026');
  await expect(changed).toHaveText('Updated December 10, 2026. Sample update.');
  // Older changes stay out of the way.
  const older = page.locator('details', { hasText: 'Older sample update.' });
  await expect(older.getByText('Older sample update.')).toBeHidden();
  await older.getByText('1 earlier update').click();
  await expect(older).toContainText('December 5, 2026: Older sample update.');
});

test('when the record leans one way, the page says so first and explains after', async ({ page }) => {
  await page.goto('stories/developing-story/');
  const note = page.locator('p', { hasText: 'The sample record leans' });
  await expect(note.locator('strong')).toHaveText('The sample record leans toward the first choice.');
  await expect(note).toContainText('This second sentence only explains why.');
});

test('the history behind a quote is as easy to read as the rest', async ({ page }) => {
  await page.goto(story);
  const [today, then] = [page.locator('#r-first .today p'), page.locator('#r-first .then p')];
  const look = (part: Locator) => part.evaluate((el) => [getComputedStyle(el).fontSize, getComputedStyle(el).color]);
  expect(await look(then)).toEqual(await look(today));
});

test('a story ends with other stories to read', async ({ page }) => {
  await page.goto(story);
  const more = page.getByRole('region', { name: 'More stories' });
  await expect(more.getByRole('link')).toHaveText(['Is this the developing sample?']);
});

test('a story page marks its topic in the menu without claiming to be that page', async ({ page }) => {
  await page.goto(story);
  const marked = page.getByRole('navigation', { name: 'Main' }).locator('a[aria-current]');
  await expect(marked).toHaveText(['Executive Power']);
  await expect(marked).toHaveAttribute('aria-current', 'true');
});

test('the news sources wait behind one line, official ones first', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto(story);
  const sources = page.locator('details', { hasText: 'news sources' });
  const links = sources.getByRole('link');
  await expect(sources.locator('summary')).toHaveText('2 news sources');
  await expect(sources.locator('a').first()).toBeHidden();
  await sources.locator('summary').click();
  await expect(links).toHaveText([/^Sample court/, /^Sample news/]);
  for (const link of await links.all()) expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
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
  await page.getByRole('button', { name: 'Switch to dark mode' }).click();
  await expect(sun).toBeVisible();
  await expect(moon).toBeHidden();
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.getByRole('button', { name: 'Switch to light mode' }).click();
  await expect(moon).toBeVisible();
  await expect(sun).toBeHidden();
});

test('each side leads with the quote readers say fits best, and the sides stay put', async ({ page }) => {
  await page.goto('stories/developing-story/');
  await expect(page.locator('.reply.on1').first()).toHaveAttribute('id', 'r-zephyr');
  await expect(page.locator('.reply .side').first()).toHaveText('One sample argument');
  // Nine votes are too few to move a quote.
  await page.goto('stories/settled-story/');
  await expect(page.locator('.reply.on1').first()).toHaveAttribute('id', 'r-first');
});
