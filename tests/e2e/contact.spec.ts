import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { startService } from './service.ts';

test('anyone can write to us without an account', async ({ page }) => {
  const service = await startService(page);
  await page.goto('');
  await page.getByRole('contentinfo').getByRole('link', { name: 'Report an error' }).click();
  await expect(page.locator('h1')).toHaveText('Contact us');
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByText('Write something first.')).toBeVisible();
  await page.getByLabel('Your message').fill('The date on the war story is wrong.');
  await page.getByLabel('Your email').fill('nobody');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByText("That email address doesn't look right.")).toBeVisible();
  await page.getByLabel('Your email').fill('reader@example.com');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByText('Thanks. We got your message.')).toBeFocused();
  expect(service.messages).toEqual([{ id: 1, body: 'The date on the war story is wrong.', reply_to: 'reader@example.com' }]);
});

test('a message that could not be sent stays, and there is another way to reach us', async ({ page }) => {
  await startService(page, { down: true });
  await page.goto('contact/');
  await page.getByLabel('Your message').fill('Keep me.');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByText("We can't reach the service right now.")).toBeVisible();
  await expect(page.getByLabel('Your message')).toHaveValue('Keep me.');
  await expect(page.locator('main').getByRole('link', { name: /GitHub/ })).toHaveAttribute('href', /github\.com\/.+\/issues$/);
});
