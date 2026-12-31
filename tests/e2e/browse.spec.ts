import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const menu = (page: Page) => page.getByRole('navigation', { name: 'Main' });
const stories = (page: Page) => menu(page).locator('summary', { hasText: 'All stories' });

test('one menu holds every page, with the topics under All stories', async ({ page }) => {
  await page.goto('');
  await expect(page.getByRole('banner').getByRole('navigation')).toHaveCount(1);
  await expect(menu(page).locator('.bar > li:visible')).toHaveText(['All stories', 'People', 'Your matches', 'About', 'Search', 'Sign in', 'Switch to dark mode'], { useInnerText: true });
  await expect(menu(page).getByRole('link', { name: 'AI' })).toBeHidden();
  await stories(page).click();
  await expect(menu(page).locator('.topics a:visible')).toHaveText(['All stories', 'AI', 'Executive Power']);
  await expect(menu(page).locator('.topics a[aria-current]')).toHaveText(['All stories']);

  await menu(page).getByRole('link', { name: 'AI' }).click();
  await expect(page).toHaveURL(/topics\/ai\/$/);
  await expect(page.locator('h1')).toHaveText('AI');
  await expect(page.locator('main article h2')).toHaveText(['Is this the developing sample?']);
  await expect(page.locator('[aria-current="page"]')).toHaveText(['AI']);
});

test('the list of topics works by keyboard and gets out of the way', async ({ page }) => {
  await page.goto('');
  const topic = menu(page).getByRole('link', { name: 'AI' });
  await stories(page).focus();
  await page.keyboard.press('Enter');
  await expect(topic).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(topic).toBeHidden();
  await expect(stories(page)).toBeFocused();

  await page.keyboard.press('Enter');
  for (let i = 0; i < 4; i++) await page.keyboard.press('Tab');
  await expect(menu(page).getByRole('link', { name: 'People' })).toBeFocused();
  await expect(topic).toBeHidden();

  await stories(page).click();
  await page.locator('h1').click();
  await expect(topic).toBeHidden();
});

test('the menu is one row on a wide screen, and a button on a phone', async ({ page }) => {
  for (const width of [656, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('');
    await expect(page.getByRole('button', { name: 'Menu' })).toBeHidden();
    const tops = await menu(page).locator('.bar > li').evaluateAll((all) => all.map((item) => Math.round(item.getBoundingClientRect().top)));
    expect(new Set(tops).size, `one row at ${width}`).toBe(1);
    // The row sits in the middle, under the site's name.
    const middle = (all: Element[]) => (all[0]!.getBoundingClientRect().left + all.at(-1)!.getBoundingClientRect().right) / 2;
    expect(Math.abs((await menu(page).locator('.bar > li').evaluateAll(middle)) - (await page.locator('.wordmark').evaluateAll(middle)))).toBeLessThan(2);
  }
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('stories/settled-story/');
  expect((await page.getByRole('main').boundingBox())!.y).toBeLessThan(80);
  await expect(menu(page).locator('.bar')).toBeHidden();
  const open = page.getByRole('button', { name: 'Menu' });
  await open.click();
  await expect(open).toHaveAttribute('aria-expanded', 'true');
  for (const name of ['People', 'Your matches', 'About', 'Search', 'Sign in']) await expect(menu(page).getByRole('link', { name })).toBeVisible();
  await stories(page).click();
  // The topics push the rest of the menu down instead of covering it.
  const box = async (name: string) => (await menu(page).getByRole('link', { name }).boundingBox())!;
  expect((await box('People')).y).toBeGreaterThan((await box('Executive Power')).y);
  for (const link of await menu(page).getByRole('link').all()) expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(40);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(menu(page).locator('.bar')).toBeHidden();
  await expect(open).toBeFocused();
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`the open menu has no accessibility problems in ${colorScheme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    for (const width of [1280, 360]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('people/');
      if (width < 500) await page.getByRole('button', { name: 'Menu' }).click();
      await stories(page).click();
      const { violations } = await new AxeBuilder({ page }).include('header').analyze();
      expect(violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.html}`))).toEqual([]);
    }
  });
}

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

test('a person page leads with the quotes, and the fine print follows them', async ({ page }) => {
  const top = async (text: string | RegExp) => (await page.getByText(text).first().boundingBox())!.y;
  await page.goto('people/modern-voice/');
  const quotes = (await page.locator('main blockquote').last().boundingBox())!.y;
  expect(await top('90% of Americans know the name')).toBeGreaterThan(quotes);
  await page.goto('people/james-madison/');
  const last = (await page.locator('main blockquote').last().boundingBox())!.y;
  expect(await top(/^Portrait:/)).toBeGreaterThan(last);
  expect(await top('One of the six founders')).toBeGreaterThan(last);
});

test('a portrait leads to its person, on the People page and beside a quote', async ({ page }) => {
  for (const [path, area] of [['people/', page.getByRole('main').getByRole('listitem').filter({ hasText: 'James Madison' })], ['stories/settled-story/', page.locator('#r-first')]] as const) {
    await page.goto(path);
    // The name's link covers the portrait, so press the place, not the picture.
    await area.locator('.portrait').first().click({ force: true });
    await expect(page.locator('h1')).toHaveText('James Madison');
  }
});

test('the promise about quotes is on the About page, not under every page', async ({ page }) => {
  await page.goto('people/');
  await expect(page.getByRole('contentinfo')).not.toContainText('word for word');
  await page.goto('about/');
  await expect(page.getByRole('main')).toContainText('word for word');
  await expect(page.getByRole('main')).toContainText('We never claim to know which side a speaker would take today.');
});

test('search reaches words inside a closed passage and opens it', async ({ page }) => {
  await page.goto('');
  await page.getByRole('link', { name: 'Search' }).click();
  await page.getByRole('searchbox').fill('zephyr');
  const results = page.locator('.results');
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
  await page.goto('search/');
  await page.getByRole('searchbox').fill('argument');
  await expect(page.getByText('Nothing on that yet.')).toBeVisible();
});

test('a word that is nowhere on the site finds nothing, not words that look like it', async ({ page }) => {
  await page.goto('search/');
  await expect(page.getByText('Search needs JavaScript')).toBeHidden();
  await page.getByRole('searchbox').fill('sample');
  await expect(page.locator('.result').first()).toBeVisible();
  // "The" is on every page, and the search tool offers it to anyone who types "theory".
  for (const word of ['qwertyuiop', 'theory', 'sample theory']) {
    await page.getByRole('searchbox').fill(word);
    await expect(page.getByText('Nothing on that yet.')).toBeVisible();
    await expect(page.locator('.result')).toHaveCount(0);
  }
  await page.getByRole('link', { name: 'see all stories' }).click();
  await expect(page.locator('h1')).toHaveText('All stories');
});

test('search leaves out the hidden out-of-date notice', async ({ page }) => {
  await page.goto('search/');
  await page.getByRole('searchbox').fill('latest');
  await expect(page.getByText('Nothing on that yet.')).toBeVisible();
});

test('search shows words from the story, not the dates around its headline', async ({ page }) => {
  await page.goto('search/');
  await page.getByRole('searchbox').fill('settled');
  const found = page.locator('.result:has(h2 a[href*="/stories/settled-story/"])');
  await expect(found).toContainText('sample');
  await expect(found).not.toContainText('Checked');
  await expect(found).not.toContainText(/2026\. Is this/);
});

test('a search is still there when the reader comes back to it', async ({ page }) => {
  await page.goto('search/');
  await page.getByRole('searchbox').fill('zephyr');
  await page.getByRole('link', { name: 'Is this the settled sample?' }).click();
  await expect(page.locator('h1')).toHaveText('Is this the settled sample?');
  await page.goBack();
  await expect(page.getByRole('searchbox')).toHaveValue('zephyr');
  await expect(page.getByRole('link', { name: 'Is this the settled sample?' })).toBeVisible();
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });
  test('a story shows its full date', async ({ page }) => {
    await page.goto('');
    await expect(page.locator('.stories .when')).toHaveText(['December 1, 2026', 'November 1, 2026']);
  });
  test('the search page points to the topics instead', async ({ page }) => {
    await page.goto('search/');
    await expect(page.getByText('Search needs JavaScript')).toBeVisible();
    await stories(page).click();
    await expect(menu(page).getByRole('link', { name: 'AI' })).toBeVisible();
    await page.setViewportSize({ width: 360, height: 740 });
    await expect(menu(page).getByRole('link', { name: 'People' })).toBeVisible();
  });
});

test('every page leads to the About page, the wrongly credited quotes and a way to report an error', async ({ page }) => {
  await page.goto('documents/sample-paper/');
  await page.getByRole('banner').first().getByRole('link', { name: 'About' }).click();
  await expect(page.locator('h1')).toHaveText('About this site');
  await expect(page.locator('main')).toContainText('Claude');
  await expect(page.getByRole('contentinfo').getByRole('link', { name: /^Report an error/ })).toHaveAttribute('href', '/wisdom-reprinted/contact/');

  await page.getByRole('contentinfo').getByRole('link', { name: 'Wrongly credited quotes' }).click();
  await expect(page.locator('main blockquote')).toHaveText(['“Always check the sample.”']);
  await expect(page.getByText('No evidence found that he said it.')).toBeVisible();
  await expect(page.getByRole('main').getByRole('link', { name: /^Sample Archive/ })).toHaveAttribute('href', 'https://example.com/check');
});

test('a mistyped address leads back to the stories', async ({ page }) => {
  expect((await page.goto('no-such-page/'))!.status()).toBe(404);
  await expect(page.locator('h1')).toHaveText('Page not found');
  await page.getByRole('main').getByRole('link', { name: 'See all stories' }).click();
  await expect(page.locator('h1')).toHaveText('All stories');
});

test('the page with all stories lists every one, month by month', async ({ page }) => {
  await page.goto('');
  await stories(page).click();
  await menu(page).getByRole('link', { name: 'All stories' }).click();
  await expect(page.locator('h1')).toHaveText('All stories');
  await expect(menu(page).locator('[aria-current="page"]')).toHaveText('All stories');
  await expect(page.locator('main h2')).toHaveText(['December 2026', 'November 2026']);
  await expect(page.locator('main li')).toHaveText([/^AI\s*December 1\s*Is this the developing sample\?$/, /^Executive Power\s*November 1\s*Is this the settled sample\?$/]);
  await page.getByRole('main').getByRole('link', { name: 'Is this the settled sample?' }).click();
  await expect(page).toHaveURL(/stories\/settled-story\/$/);
});

test('each card has one sentence, one whole quote and one link', async ({ page }) => {
  await page.goto('');
  const cards = page.locator('.stories article');
  await expect(cards).toHaveCount(2);
  await expect(cards.nth(0)).toHaveClass(/lead/);
  await expect(cards.nth(0)).toContainText('A sample court made a sample ruling for these tests.');
  await expect(cards.nth(0).getByRole('link')).toHaveText(['Is this the developing sample?', 'Read the story']);
  await expect(cards.nth(1)).toContainText('Another sample court settled the matter for good.');
  await expect(cards.nth(1).getByRole('link')).toHaveText(['Is this the settled sample?']);
  for (const card of await cards.all()) {
    await expect(card).not.toContainText('simply adds a few more words');
    await expect(card.locator('blockquote:visible')).toHaveCount(1);
  }
  // Each card shows its picture. A story without one gets the drawing of a newspaper.
  for (const picture of await cards.locator('.picture img').all()) await expect.poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
});

test('pressing anywhere on a card opens its story', async ({ page }) => {
  for (const [name, part] of [['settled', 'figcaption'], ['settled', '.picture'], ['developing', '.picture']] as const) {
    await page.goto('');
    const spot = page.locator('article', { hasText: `${name} sample` }).locator(part).first();
    await spot.scrollIntoViewIfNeeded();
    const place = (await spot.boundingBox())!;
    await page.mouse.click(place.x + place.width / 2, place.y + place.height / 2);
    await expect(page).toHaveURL(new RegExp(`stories/${name}-story/$`));
  }
});

test('the front page leads on to every story', async ({ page }) => {
  await page.goto('');
  await page.getByRole('main').getByRole('link', { name: 'See all 2 stories' }).click();
  await expect(page.locator('h1')).toHaveText('All stories');
});

test('dates are said the way people say them, and stay right without a rebuild', async ({ page }) => {
  const dates = page.locator('.stories .when');
  await page.clock.setFixedTime(new Date('2026-12-02T12:00:00'));
  await page.goto('topics/executive-power/');
  await expect(dates).toHaveText(['Updated yesterday']);
  await page.clock.setFixedTime(new Date('2026-12-10T12:00:00'));
  await page.goto('');
  await expect(dates).toHaveText(['Updated today', 'November 1, 2026']);
});

test('the people page lists everyone quoted, oldest first', async ({ page }) => {
  await page.goto('');
  await page.getByRole('banner').first().getByRole('link', { name: 'People' }).click();
  await expect(page.locator('h1')).toHaveText('People we quote');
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

test('nothing shows below a portrait', async ({ page }) => {
  for (const width of [360, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    for (const path of ['', 'stories/settled-story/', 'people/']) {
      await page.goto(path);
      const strips = await page.locator('.portrait:visible').evaluateAll((all) => all.map((each) => Math.round(each.getBoundingClientRect().height - each.querySelector('img')!.getBoundingClientRect().height)));
      expect(strips.length).toBeGreaterThan(0);
      expect(strips.filter((extra) => extra !== 0), `${path || 'front page'} at ${width}`).toEqual([]);
    }
  }
});

test('a page downloads little code of its own', async ({ page }) => {
  for (const path of ['', 'stories/settled-story/', 'your-matches/', 'search/']) {
    let size = 0;
    page.on('response', async (response) => {
      if (response.url().includes('/_astro/') && response.request().resourceType() === 'script') size += (await response.body().catch(() => '')).length;
    });
    await page.goto(path, { waitUntil: 'networkidle' });
    page.removeAllListeners('response');
    expect(size / 1000, `${path || 'front page'}, in KB`).toBeLessThan(60);
  }
});

test('if the search tool fails to load, the page says so instead of showing nothing', async ({ page }) => {
  await page.goto('search/');
  await expect(page.getByText('Search did not load')).toBeHidden();
  // The tool itself, the list of what it can search, and the text it shows for each result.
  for (const missing of ['**/pagefind/**', '**/pagefind-entry.json*', '**/pagefind/fragment/**']) {
    await page.route(missing, (route) => route.fulfill({ status: 404, body: '' }));
    await page.goto('search/');
    if (missing.includes('fragment')) await page.getByRole('searchbox').fill('zephyr');
    await expect(page.getByText('Search did not load'), missing).toBeVisible();
    await page.unroute(missing);
  }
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
