import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

for (const colorScheme of ['light', 'dark'] as const) {
  for (const path of ['', 'stories/settled-story/#r-first', 'documents/sample-paper/', 'topics/ai/', 'people/modern-voice/', 'search/']) {
    test(`text is easy to read in ${colorScheme} mode: /${path}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme });
      await page.goto(path);
      const { violations, passes } = await new AxeBuilder({ page }).withRules(['color-contrast']).analyze();
      expect(violations.flatMap((v) => v.nodes.map((n) => n.html))).toEqual([]);
      expect(passes).toHaveLength(1);
    });
  }

  test(`search results are easy to read in ${colorScheme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto('search/');
    await page.getByRole('searchbox').fill('zephyr');
    await expect(page.getByRole('link', { name: 'Is this the settled sample?' })).toBeVisible();
    const { violations } = await new AxeBuilder({ page }).withRules(['color-contrast', 'label']).analyze();
    expect(violations.flatMap((v) => v.nodes.map((n) => n.html))).toEqual([]);
  });
}
