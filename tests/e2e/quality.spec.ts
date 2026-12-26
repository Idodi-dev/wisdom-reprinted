import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const paths = [
  '',
  'stories/settled-story/#r-first',
  'documents/sample-paper/',
  'people/modern-voice/',
  'topics/ai/',
  'search/',
  'about/',
  'misattributed/',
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
