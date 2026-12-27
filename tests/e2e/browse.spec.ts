import { expect, test } from '@playwright/test';

test('a topic tab shows only its stories and is marked as current', async ({ page }) => {
  await page.goto('');
  const tabs = page.getByRole('navigation', { name: 'Topics' }).getByRole('link');
  await expect(tabs).toHaveText(['All stories', 'AI', 'Executive Power']);
  await expect(tabs.nth(0)).toHaveAttribute('aria-current', 'page');

  await tabs.nth(1).click();
  await expect(page).toHaveURL(/topics\/ai\/$/);
  await expect(page.locator('h1')).toHaveText('AI');
  await expect(page.locator('main article h2')).toHaveText(['Is this the developing sample?']);
  await expect(page.locator('[aria-current="page"]')).toHaveText(['AI']);
});

test('a name leads to a page with all that person\'s quotes and their stories', async ({ page }) => {
  await page.goto('stories/settled-story/');
  await page.locator('#r-zephyr').getByRole('link', { name: 'James Madison' }).click();
  await expect(page.locator('h1')).toHaveText('James Madison');
  await expect(page.locator('main blockquote')).toHaveText(['“The key sentence sits in the middle—right here.”', '“...right here. A last sentence”', '“Another paragraph”']);

  const quote = page.locator('#zephyr');
  await expect(quote.getByRole('link', { name: /^Is this/ })).toHaveText(['Is this the developing sample?', 'Is this the settled sample?']);
  await quote.getByRole('link', { name: 'Is this the settled sample?' }).click();
  await expect(page).toHaveURL(/stories\/settled-story\/#r-zephyr$/);
  await expect(page.locator('#r-zephyr details.passage')).toHaveAttribute('open', '');
});

test('a wider voice shows the poll behind the choice, and a founder has none', async ({ page }) => {
  await page.goto('people/modern-voice/');
  await expect(page.getByText('90% of Americans know the name and 80% have a positive opinion')).toBeVisible();
  await expect(page.getByRole('link', { name: /^Sample poll/ })).toHaveAttribute('href', 'https://example.com/poll');
  await page.goto('people/james-madison/');
  await expect(page.getByText('of Americans know the name')).toHaveCount(0);
});

test('search reaches words inside a closed passage and opens it', async ({ page }) => {
  await page.goto('');
  await page.getByRole('link', { name: 'Search' }).click();
  await page.getByRole('searchbox').fill('zephyr');
  const results = page.locator('pagefind-results');
  await expect(results.getByRole('link', { name: 'Is this the settled sample?' })).toBeVisible();
  // Full documents would flood the results, so only stories and people are searched.
  await expect(results.locator('a[href*="/documents/"]')).toHaveCount(0);

  // The words show once, under the speaker, and not again under the story.
  await expect(results.locator('.result', { hasText: 'settled sample' }).locator('mark')).toHaveCount(1);
  await results.locator('a[href*="/stories/settled-story/#"]').click();
  await expect(page.locator('#r-zephyr details.passage')).toHaveAttribute('open', '');
  await expect(page.locator('#r-zephyr')).toBeInViewport();
});

test('search never shows one side\'s heading under a speaker from the other side', async ({ page }) => {
  // The headings are left out of the search index, so searching for one finds only near matches.
  await page.goto('search/');
  await page.getByRole('searchbox').fill('argument');
  await expect(page.locator('.result mark').first()).toBeVisible();
  await expect(page.locator('.result mark', { hasText: /argument/i })).toHaveCount(0);
});

test('a search with no results says so', async ({ page }) => {
  await page.goto('search/');
  await expect(page.getByText('Search needs JavaScript')).toBeHidden();
  await page.getByRole('searchbox').fill('qwertyuiop');
  await expect(page.getByRole('main').getByText('No results for qwertyuiop')).toBeVisible();
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });
  test('the search page points to the topics instead', async ({ page }) => {
    await page.goto('search/');
    await expect(page.getByText('Search needs JavaScript')).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Topics' }).getByRole('link', { name: 'AI' })).toBeVisible();
  });
});

test('every page leads to how we choose, the misattributed quotes and a way to report an error', async ({ page }) => {
  await page.goto('documents/sample-paper/');
  await page.getByRole('banner').first().getByRole('link', { name: 'How we choose' }).click();
  await expect(page.locator('h1')).toHaveText('How we choose');
  await expect(page.locator('main')).toContainText('Claude');
  await expect(page.getByRole('contentinfo').getByRole('link', { name: /^Report an error/ })).toHaveAttribute('href', '/wisdom-reprinted/contact/');

  await page.getByRole('contentinfo').getByRole('link', { name: 'Misattributed quotes' }).click();
  await expect(page.locator('main blockquote')).toHaveText(['“Always check the sample.”']);
  await expect(page.getByText('No evidence found that he said it.')).toBeVisible();
  await expect(page.getByRole('main').getByRole('link', { name: /^Sample Archive/ })).toHaveAttribute('href', 'https://example.com/check');
});

test('a mistyped address leads back to the stories', async ({ page }) => {
  expect((await page.goto('no-such-page/'))!.status()).toBe(404);
  await expect(page.locator('h1')).toHaveText('Page not found');
  await page.getByRole('main').getByRole('link', { name: 'See all stories' }).click();
  await expect(page.locator('h1')).toHaveText('The news, up for debate');
});

test('the newest story leads the home page and the rest are shorter', async ({ page }) => {
  await page.goto('');
  const cards = page.locator('.stories article');
  await expect(cards).toHaveCount(2);
  await expect(cards.nth(0).locator('blockquote')).toHaveCount(2);
  await expect(cards.nth(1).locator('blockquote')).toHaveCount(1);
  await expect(cards.nth(0)).toContainText('simply adds a few more words');
  await expect(cards.nth(1)).not.toContainText('simply adds a few more words');
  // Each card shows its picture. A story without one gets the drawing of a newspaper.
  for (const picture of await cards.locator('.picture img').all()) await expect.poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
});

test('every card has a link straight to its quotes', async ({ page }) => {
  await page.goto('');
  const links = page.getByRole('main').getByRole('link', { name: 'Read 4 quotes from both sides' });
  await expect(links).toHaveCount(2);
  await expect(links.nth(1)).toHaveAccessibleDescription('Is this the settled sample?');
  await links.nth(1).click();
  await expect(page).toHaveURL(/stories\/settled-story\/#past$/);
  await expect(page.getByRole('heading', { name: 'The past weighs in' })).toBeInViewport();
});

test('the people page lists everyone quoted, oldest first', async ({ page }) => {
  await page.goto('');
  await page.getByRole('banner').first().getByRole('link', { name: 'People' }).click();
  await expect(page.locator('h1')).toHaveText('People');
  await expect(page.locator('main h2')).toHaveText(['James Madison', 'Modern Voice']);
  await expect(page.getByText('3 quotes')).toBeVisible();
  await expect(page.getByText('1 quote', { exact: true })).toBeVisible();
  await page.getByRole('main').getByRole('link', { name: 'Modern Voice' }).click();
  await expect(page.locator('h1')).toHaveText('Modern Voice');
});

test('a portrait loads and is credited, and a person without one still has a full page', async ({ page }) => {
  await page.goto('people/james-madison/');
  const portrait = page.getByRole('img', { name: 'Portrait of James Madison' });
  await expect(portrait).toBeVisible();
  await expect.poll(() => portrait.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await expect(page.getByRole('link', { name: /^Sample museum/ })).toHaveAttribute('href', 'https://example.com/portrait');
  await page.goto('people/modern-voice/');
  await expect(page.locator('main img')).toHaveCount(0);
  await expect(page.locator('h1')).toHaveText('Modern Voice');
});

test('if the search tool fails to load, the page says so instead of showing nothing', async ({ page }) => {
  await page.goto('search/');
  await expect(page.getByText('Search did not load')).toBeHidden();
  await page.route('**/pagefind/**', (route) => route.fulfill({ status: 404, body: '' }));
  await page.reload();
  await expect(page.getByText('Search did not load')).toBeVisible();
});

test('pictures come in the lighter format, and link previews keep the usual one', async ({ page }) => {
  await page.goto('stories/developing-story/');
  const cover = page.locator('.cover img');
  await expect.poll(() => cover.evaluate((img: HTMLImageElement) => img.currentSrc.endsWith('.avif') && img.naturalWidth > 0)).toBe(true);
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', /\.jpg$/);
  await page.goto('people/');
  const face = page.locator('.portrait img').first();
  await face.scrollIntoViewIfNeeded();
  await expect.poll(() => face.evaluate((img: HTMLImageElement) => img.currentSrc.endsWith('.avif') && img.naturalWidth > 0)).toBe(true);
});
