import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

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

for (const path of paths) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`no accessibility problems in ${colorScheme} mode: /${path}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme });
      expect((await page.goto(path))!.status()).toBe(200);
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.html}`))).toEqual([]);
    });
  }

  test(`fits a phone without sideways scrolling: /${path}`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    expect((await page.goto(path))!.status()).toBe(200);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });
}

for (const path of ['', 'stories/settled-story/']) {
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
