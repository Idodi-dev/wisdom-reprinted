import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { comment, signedIn, startService } from './service.ts';

const paths = [
  '',
  'stories/',
  'stories/settled-story/#r-first',
  'documents/sample-paper/',
  'people/',
  'people/modern-voice/',
  'people/james-madison/',
  'topics/ai/',
  'search/',
  'about/',
  'misattributed/',
  'account/',
  'privacy/',
  'comment-rules/',
  'your-matches/',
];

/** What doesn't fit on a narrow screen: the page itself, or words cut in two because their box is too small. */
const doesNotFit = (page: Page) => page.evaluate(() => {
  const found = document.documentElement.scrollWidth > innerWidth ? ['the page scrolls sideways'] : [];
  const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, (node) => (node.parentElement!.checkVisibility() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP));
  while (texts.nextNode()) {
    for (const { index, 0: word } of texts.currentNode.textContent!.matchAll(/[\p{L}'’]{2,}/gu)) {
      const range = document.createRange();
      range.setStart(texts.currentNode, index);
      range.setEnd(texts.currentNode, index + word.length);
      if (new Set([...range.getClientRects()].map(({ top }) => top)).size > 1) found.push(`"${word}" is cut in two`);
    }
  }
  return found;
});
/** A common small phone, and the narrowest one still in use. */
const NARROW = [360, 320];

for (const path of paths) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`no accessibility problems in ${colorScheme} mode: /${path}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme });
      expect((await page.goto(path))!.status()).toBe(200);
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.html}`))).toEqual([]);
    });
  }

  test(`fits a phone: /${path}`, async ({ page }) => {
    expect((await page.goto(path))!.status()).toBe(200);
    for (const width of NARROW) {
      await page.setViewportSize({ width, height: 740 });
      expect.soft(await doesNotFit(page), `${width} px`).toEqual([]);
    }
  });
}

/** Everything that is hard to press on a phone: controls with less than 44 pixels of room, up and down, that aren't part of a sentence. */
const hardToPress = (page: Page) => page.evaluate(() => {
  const found: string[] = [];
  for (const control of document.querySelectorAll<HTMLElement>('a[href], button, summary, input, select, textarea')) {
    if (!control.checkVisibility({ visibilityProperty: true }) || control.getBoundingClientRect().right < 0) continue;
    const sentence = control.closest<HTMLElement>('p, li, dd, h2, h3, label');
    if (control.matches('a') && getComputedStyle(control).display === 'inline' && sentence && sentence.innerText.trim().length > control.innerText.trim().length + 3) continue;
    control.scrollIntoView({ block: 'center' });
    const box = control.getClientRects()[0]!;
    const [x, y] = [box.left + Math.min(box.width / 2, 30), box.top + box.height / 2];
    const answers = (up: number) => {
      const at = document.elementFromPoint(x, y - up)?.closest('a, button, summary, input, select, textarea, label');
      return at === control || (at instanceof HTMLLabelElement && at.control === control);
    };
    let room = 1;
    for (const way of [1, -1]) for (let i = 1; i < 44 && answers(i * way); i++) room++;
    if (room < 44) found.push(`${room}px: ${control.innerText.trim() || control.outerHTML.slice(0, 80)}`);
  }
  return found;
});

for (const path of [...paths, 'contact/', 'no-such-page/']) {
  test(`everything is easy to press on a phone: /${path}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(path);
    expect(await hardToPress(page)).toEqual([]);
    if (path) return;
    await page.getByRole('button', { name: 'Menu' }).click();
    await page.getByRole('banner').getByText('All stories').first().click();
    expect(await hardToPress(page)).toEqual([]);
  });
}

test('what members and the owner use fits a phone and is easy to press', async ({ page }) => {
  await startService(page, {
    name: 'Anna', canReview: true, approved: true, sides: { 'settled-story': 1, 'developing-story': 2 },
    comments: [comment(1, 'A thought.'), comment(2, 'An answer.', { parent: 1 }), comment(3, 'My own.', { mine: true, name: 'Anna' })],
    queue: [{ id: 9, story: 'settled-story', quote: null, name: 'Ben', body: 'Hello', reason: 'new' }],
    messages: [{ id: 1, body: 'A mistake.', reply_to: 'someone@example.com' }],
  });
  await signedIn(page);
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [path, ready] of [['account/', 'Signed in as Anna'], ['stories/settled-story/', 'A thought.'], ['your-matches/', 'Your votes (2)'], ['review/', 'Hello']] as const) {
    await page.goto(path);
    if (path.startsWith('stories')) await page.locator('#discussion').scrollIntoViewIfNeeded();
    await expect(page.getByText(ready).first()).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    expect.soft(await hardToPress(page), path).toEqual([]);
    for (const width of NARROW) {
      await page.setViewportSize({ width, height: 740 });
      expect.soft(await doesNotFit(page), `${path} at ${width} px`).toEqual([]);
    }
  }
});

test('the arrow after an outside link never stands alone on a line', async ({ page }) => {
  for (const path of ['misattributed/', 'stories/settled-story/']) {
    await page.goto(path);
    const alone = await page.evaluate(() => {
      const links = [...document.querySelectorAll<HTMLElement>('main a[target="_blank"]')].filter((link) => link.checkVisibility() && link.querySelector('svg'));
      const found = new Set<string>();
      // Many widths, because where a line breaks depends on it. No line on the site is narrower than the first.
      for (let width = 160; width <= 400; width += 4) {
        for (const link of links) {
          link.style.cssText = `display: block; width: ${width}px`;
          const words = document.createRange();
          words.selectNodeContents([...link.childNodes].find((node) => node.nodeType === Node.TEXT_NODE && node.textContent!.trim())!);
          const [last, arrow] = [[...words.getClientRects()].at(-1)!, link.querySelector('svg')!.getBoundingClientRect()];
          if (arrow.top > last.bottom) found.add(`${link.textContent} at ${width} px`);
        }
      }
      return [links.length > 0, ...found];
    });
    expect(alone).toEqual([true]);
  }
});

test('joining is easy on a phone', async ({ page }) => {
  await startService(page);
  await signedIn(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('account/');
  await expect(page.getByLabel('Public name')).toBeVisible();
  expect(await hardToPress(page)).toEqual([]);
});

for (const path of paths) {
  test(`keeps to seven text sizes: /${path}`, async ({ page }) => {
    await page.goto(path);
    const sizes = await page.evaluate(() => {
      const words = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, (node) => (node.textContent!.trim() && node.parentElement!.checkVisibility() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP));
      const found = new Set<string>();
      while (words.nextNode()) found.add(getComputedStyle(words.currentNode.parentElement!).fontSize);
      return [...found];
    });
    expect(sizes.length, sizes.join(', ')).toBeLessThanOrEqual(7);
  });
}

for (const colorScheme of ['light', 'dark'] as const) {
  test(`no accessibility problems in search results in ${colorScheme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto('search/');
    await page.getByRole('searchbox').fill('zephyr');
    await expect(page.getByRole('link', { name: 'Is this the settled sample?' })).toBeVisible();
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.html}`))).toEqual([]);
  });
}

for (const colorScheme of ['light', 'dark'] as const) {
  test(`the search box stands out in ${colorScheme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto('search/');
    const box = page.getByRole('searchbox');
    await expect(box).toHaveCSS('border-top-width', '2px');
    const fills = await box.evaluate((el) => [getComputedStyle(el).backgroundColor, getComputedStyle(document.body).backgroundColor]);
    expect(fills[0]).not.toBe(fills[1]);
    const contrast = await box.evaluate((box) => {
      const light = (color: string) => {
        const context = document.createElement('canvas').getContext('2d')!;
        context.fillStyle = color;
        context.fillRect(0, 0, 1, 1);
        const [r, g, b] = [...context.getImageData(0, 0, 1, 1).data].map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
      };
      const [a, b] = [light(getComputedStyle(box).borderTopColor), light(getComputedStyle(document.body).backgroundColor)];
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    });
    expect(contrast).toBeGreaterThanOrEqual(4.5);
  });
}
