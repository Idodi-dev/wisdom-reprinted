import { expect, test, type Page } from '@playwright/test';
import { signedIn, startService } from './service.ts';

const google = (page: Page) => page.getByRole('button', { name: 'Continue with Google' });
const join = async (page: Page, name: string) => {
  await page.getByLabel('Public name').fill(name);
  await page.getByLabel("I'm 13 or older").check();
  await page.getByRole('button', { name: 'Join' }).click();
};
const votesSent = (service: { calls: { name: string }[] }) => service.calls.filter((call) => call.name === 'cast_vote').length;

test('someone new signs in with Google, chooses a name and joins', async ({ page }) => {
  const service = await startService(page, { taken: ['Anna'] });
  await page.goto('');
  await page.getByRole('link', { name: 'Sign in' }).click();
  await expect(page.locator('main').getByRole('link', { name: /privacy/i })).toBeVisible();
  await google(page).click();
  await page.getByRole('link', { name: 'Yes' }).click();

  await expect(page).toHaveURL(/\/account\/$/);
  await join(page, 'Anna');
  await expect(page.getByText('That name is taken. Try another one.')).toBeVisible();
  await expect(page.getByLabel('Public name')).toHaveValue('Anna');
  await expect(page.getByLabel('Public name')).toHaveAttribute('aria-invalid', 'true');
  await join(page, 'Anna B');
  await expect(page.getByRole('heading', { name: 'Signed in as Anna B' })).toBeFocused();
  expect(service.calls.filter((call) => call.name === 'join_site').at(-1)!.args).toEqual({ p_name: 'Anna B', p_is_13: true });
  await expect(page.getByRole('banner').getByRole('link', { name: 'Account' })).toBeVisible();
});

test('nobody joins without saying they are 13 or older, and anyone can back out', async ({ page }) => {
  const service = await startService(page);
  await signedIn(page);
  await page.goto('account/');
  await page.getByLabel('Public name').fill('Young Reader');
  await page.getByRole('button', { name: 'Join' }).click();
  await expect(page.getByText('You need to be 13 or older to join.')).toBeVisible();
  expect(service.calls.some((call) => call.name === 'join_site')).toBe(false);

  await page.getByRole('button', { name: 'Cancel and remove my sign-in' }).click();
  await expect(page.getByText('Your sign-in is removed.')).toBeVisible();
  expect(service.calls.at(-1)!.name).toBe('delete_my_account');
  await expect(page.getByRole('banner').getByRole('link', { name: 'Sign in' })).toBeVisible();
});

test('a vote made while signed out is counted once after joining', async ({ page }) => {
  const service = await startService(page, { scores: { zephyr: [2, 3] } });
  await page.goto('stories/settled-story/');
  await page.locator('#r-zephyr .fit').getByRole('button', { name: 'Yes', exact: true }).click();
  await expect(page.getByText('Your vote will be counted once you sign in.')).toBeVisible();
  await google(page).click();
  await page.getByRole('link', { name: 'Yes' }).click();
  await join(page, 'Anna');

  await expect(page).toHaveURL(/stories\/settled-story\/#r-zephyr$/);
  await expect(page.locator('#r-zephyr .score')).toHaveText('3 of 4 readers say yes');
  await expect(page.locator('#r-zephyr')).toBeInViewport();
  expect(votesSent(service)).toBe(1);
  await page.goBack();
  await page.goForward();
  await page.goto('account/');
  await expect(page.getByRole('heading', { name: 'Signed in as Anna' })).toBeVisible();
  expect(votesSent(service)).toBe(1);
});

test('a waiting vote never sends anyone to another site', async ({ page }) => {
  await startService(page, { name: 'Anna' });
  await signedIn(page);
  for (const returnTo of ['https://evil.example/', '//evil.example/', '/another-project/', 'javascript:alert(1)']) {
    await page.goto('privacy/');
    await page.evaluate((to) => sessionStorage.setItem('wisdom-pending-vote', JSON.stringify({ story: 'a', quote: 'b', fits: true, returnTo: to })), returnTo);
    await page.goto('account/');
    await expect(page.getByRole('heading', { name: 'Signed in as Anna' })).toBeVisible();
    await expect(page).toHaveURL(/\/wisdom-reprinted\/account\/$/);
  }
});

test('turning Google down leads back to a page that says so', async ({ page }) => {
  await startService(page);
  await page.goto('account/');
  await google(page).click();
  await page.getByRole('link', { name: 'No' }).click();
  await expect(page.getByText("Sign-in was cancelled, so you're not signed in.")).toBeVisible();
  await expect(google(page)).toBeVisible();
  await expect(page).toHaveURL(/\/account\/$/);
});

test('the page is called Sign in until the reader has signed in', async ({ page }) => {
  await startService(page, { name: 'Anna' });
  await page.goto('account/');
  const title = page.getByRole('heading', { level: 1 });
  await expect(google(page)).toBeVisible();
  await expect(title).toHaveText('Sign in', { useInnerText: true });
  await expect(page).toHaveTitle('Sign in | Wisdom Reprinted');
  await google(page).click();
  await page.getByRole('link', { name: 'Yes' }).click();
  await expect(page.getByRole('heading', { name: 'Signed in as Anna' })).toBeVisible();
  await expect(title).toHaveText('Account', { useInnerText: true });
  await expect(page).toHaveTitle('Account | Wisdom Reprinted');
});

test('a member can sign out', async ({ page }) => {
  await startService(page, { name: 'Anna' });
  await signedIn(page);
  await page.goto('account/');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(google(page)).toBeVisible();
  await expect(page).toHaveTitle('Sign in | Wisdom Reprinted');
  await expect(page.getByRole('banner').getByRole('link', { name: 'Sign in' })).toBeVisible();
  await page.reload();
  await expect(google(page)).toBeVisible();
});

test('deleting an account takes a second press, then says what is gone', async ({ page }) => {
  const service = await startService(page, { name: 'Anna', mine: { first: true } });
  await signedIn(page);
  await page.goto('account/');
  await page.getByRole('button', { name: 'Delete my account' }).click();
  await page.getByRole('button', { name: 'Keep it' }).click();
  expect(service.name).toBe('Anna');
  await page.getByRole('button', { name: 'Delete my account' }).click();
  await page.getByRole('button', { name: 'Yes, delete it' }).click();
  await expect(page.getByText('Your account, votes and comments are deleted.')).toBeVisible();
  expect(service.name).toBeUndefined();
  await expect(google(page)).toBeVisible();
});

test('if the service is down, the account page says so and keeps the sign-in', async ({ page }) => {
  const service = await startService(page, { name: 'Anna', down: true });
  await signedIn(page);
  await page.goto('account/');
  await expect(page.getByText("We can't reach the service right now.")).toBeVisible();
  service.down = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { name: 'Signed in as Anna' })).toBeVisible();
});

test('search engines skip the account page, and the privacy page is easy to find', async ({ page }) => {
  await page.goto('account/');
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
  await page.getByRole('contentinfo').getByRole('link', { name: 'Privacy' }).click();
  await expect(page.locator('h1')).toHaveText('Privacy');
  await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
  await page.goto('about/');
  await expect(page.getByRole('heading', { name: 'How quote votes work' })).toBeVisible();
});

test('an outage never signs out a member whose sign-in has run out', async ({ page }) => {
  const service = await startService(page, { name: 'Anna', down: true });
  await signedIn(page, { expired: true });
  await page.goto('account/');
  const retry = page.getByRole('button', { name: 'Try again' });
  await expect(retry).toBeVisible({ timeout: 11_000 });
  service.down = false;
  await retry.click();
  // By now the sign-in library waits several seconds between its own tries.
  await expect(page.getByRole('heading', { name: 'Signed in as Anna' })).toBeVisible({ timeout: 12_000 });
});

test('a vote that could not be sent after signing in is kept for the next try', async ({ page }) => {
  const service = await startService(page, { name: 'Anna' });
  service.failing = ['cast_vote'];
  await page.goto('stories/settled-story/');
  await page.locator('#r-first').getByRole('button', { name: 'Yes', exact: true }).click();
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  await page.getByRole('link', { name: 'Yes' }).click();
  await expect(page.getByText("We can't reach the service right now.")).toBeVisible();
  service.failing = [];
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page).toHaveURL(/stories\/settled-story\/#r-first$/);
  expect(service.mine).toEqual({ first: true });
});

test('if the sign-in library cannot load, pressing again can still work', async ({ page }) => {
  await startService(page);
  await page.goto('account/');
  await expect(google(page)).toBeVisible();
  await page.route('**/_astro/**', (route) => route.abort());
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  await expect(page.getByText("We can't reach the service right now.")).toBeVisible();
  await page.unroute('**/_astro/**');
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  await expect(page.getByRole('heading', { name: 'Google' })).toBeVisible();
});
