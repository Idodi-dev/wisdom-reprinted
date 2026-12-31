import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { draftPage } from '../../scripts/draft-page.ts';

// The page the owner reads before a story goes live. It is one file that has to work with nothing else around it.
const card = /^card: (.+)$/m.exec(readFileSync('tests/e2e/content/stories/settled-story.yaml', 'utf8'))![1]!;
const draft = () => draftPage('.test-dist', 'settled-story', 'https://github.com/someone/project/pull/7');

test('a draft shows the whole story and loads nothing', async ({ page }) => {
  const asked: string[] = [];
  page.on('request', (request) => { if (!request.url().startsWith('data:')) asked.push(request.url()); });
  await page.setContent(draft());
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Publish or reject it on GitHub' })).toBeVisible();
  await expect(page.getByRole('complementary', { name: 'About this draft' })).toContainText(`On the front page: ${card}`);
  // The voting choices are there to read, but do nothing.
  await expect(page.locator('.stand button').filter({ visible: true })).toHaveCount(3);
  await expect(page.locator('.stand button').first()).toBeDisabled();
  // Every picture is really in the file.
  expect(await page.locator('img:visible').evaluateAll((all) => (all as HTMLImageElement[]).every((img) => img.src.startsWith('data:')))).toBe(true);
  await page.locator('#r-first details.passage summary').click();
  await expect(page.locator('#r-first details.passage mark')).toBeVisible();
  expect(asked).toEqual([]);
});

test('a draft hides what cannot work in it', async ({ page }) => {
  await page.setContent(draft());
  for (const name of ['Sign in', 'Search', 'Discuss this quote', 'Discussion']) await expect(page.getByRole('link', { name })).toHaveCount(0);
  await expect(page.getByText('Relevant?').filter({ visible: true })).toHaveCount(0);
  await expect(page.getByRole('navigation', { name: 'Main' })).toHaveCount(0);
});

for (const width of [360, 1280]) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`a draft is readable at ${width} px in ${colorScheme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme });
      await page.setViewportSize({ width, height: 800 });
      await page.setContent(draft());
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.html}`))).toEqual([]);
    });
  }
}
