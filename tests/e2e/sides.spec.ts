import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { comment, signedIn, startService } from './service.ts';

const story = 'stories/settled-story/';
const stand = (page: Page, id = 'settled-story') => {
  const area = page.locator(`#stand-${id}`);
  return { area, side: (n: 1 | 2 | 3) => area.locator(`button[data-side="${n}"]`), tally: area.locator('.tally') };
};

test('the tenth vote brings out the results, and nothing shows before it', async ({ page }) => {
  const service = await startService(page, { name: 'Anna', totals: { 'settled-story': [5, 3, 1] } });
  await signedIn(page);
  await page.goto(story);
  const { area, side, tally } = stand(page);
  await expect(area).toContainText('Be one of the first to vote.');
  await expect(tally).toBeHidden();
  await expect(side(1)).toHaveText(/^Choose the first\s*$/);
  await side(2).click();
  await expect(tally).toHaveText('10 votes');
  await expect(side(1)).toHaveText(/Choose the first\s+50%/);
  await expect(side(2)).toHaveText(/40%/);
  await expect(side(2)).toHaveAttribute('aria-pressed', 'true');
  await expect(area.getByText('Results show after 10 votes.')).toBeHidden();
  await side(2).click();
  await expect(tally).toBeHidden();
  await expect(side(1)).toHaveText(/^Choose the first\s*$/);
  await expect(side(2)).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(() => service.sides).toEqual({});
});

test('a member who votes early learns when the results show', async ({ page }) => {
  await startService(page, { name: 'Anna' });
  await signedIn(page);
  await page.goto(story);
  await stand(page).side(1).click();
  await expect(stand(page).area.getByText('Results show after 10 votes.')).toBeVisible();
  await expect(stand(page).area.getByText('Be one of the first')).toBeHidden();
});

test('a vote is answered with one quote that agrees and one that does not', async ({ page }) => {
  await startService(page);
  await page.goto(story);
  const { area, side } = stand(page);
  const answers = area.locator('.answer');
  await expect(answers).toHaveCount(0);
  await side(2).click();
  await expect(answers).toHaveText([/^\s*Matches your vote\s*“\.\.\.right here\. A last sentence”\s*James Madison, 1788\s*$/, /^\s*The other side\s*“The key sentence sits in the middle—right here\.”\s*James Madison, 1788\s*$/]);
  await expect(answers.first().getByRole('link', { name: 'James Madison, 1788' })).toHaveAttribute('href', '/wisdom-reprinted/stories/settled-story/#r-overlap');
  await side(1).click();
  await expect(answers.first()).toContainText('The key sentence');
  await expect(answers.last()).toContainText('A last sentence');
  // Nobody here weighs both sides, so the reader gets one quote from each.
  await side(3).click();
  await expect(answers).toHaveText([/^\s*One sample argument/, /^\s*Another argument/]);
  await side(3).click();
  await expect(answers).toHaveCount(0);
});

test('the comment box asks a voter why', async ({ page }) => {
  await startService(page);
  await page.goto(story);
  await expect(page.getByRole('textbox', { name: 'Add a comment' })).toBeVisible();
  await stand(page).side(1).click();
  await expect(page.getByRole('textbox', { name: 'You voted "Choose the first". Why?' })).toBeVisible();
});

test('the vote choices are not the names over the quotes', async ({ page }) => {
  await startService(page);
  await page.goto(story);
  await expect(stand(page).area.locator('.name')).toHaveText(['Choose the first', 'Choose the second', 'Both have a point']);
  await expect(page.locator('.pair .name')).toHaveText(['One sample argument', 'Another argument']);
});

test('a visitor\'s side stays on their device until they join, then counts', async ({ page }) => {
  const service = await startService(page, { totals: { 'settled-story': [9, 0, 0] } });
  await page.goto(story);
  await stand(page).side(3).click();
  await expect(stand(page).area).toContainText('Sign in to add your vote to the count.');
  await expect(stand(page).tally).toBeHidden();
  expect(service.calls.some(({ name }) => name === 'pick_side')).toBe(false);
  await page.reload();
  await expect(stand(page).side(3)).toHaveAttribute('aria-pressed', 'true');

  await stand(page).area.getByRole('link', { name: 'Sign in' }).click();
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  await page.getByRole('link', { name: 'Yes' }).click();
  await page.getByLabel('Public name').fill('Anna');
  await page.getByLabel("I'm 13 or older").check();
  await page.getByRole('button', { name: 'Join' }).click();
  await expect(page).toHaveURL(/stories\/settled-story\/#stand-settled-story$/);
  await expect(stand(page).tally).toHaveText('10 votes');
  await expect(stand(page).area).not.toContainText('Sign in');
  await expect(stand(page).side(3)).toHaveAttribute('aria-pressed', 'true');
  expect(service.sides).toEqual({ 'settled-story': 3 });
  expect(await page.evaluate(() => localStorage.getItem('wisdom-sides'))).toBeNull();
});

test('a vote that could not be saved goes back and says so', async ({ page }) => {
  await startService(page, { name: 'Anna', sides: { 'settled-story': 1 }, failing: ['pick_side'] });
  await signedIn(page);
  await page.goto(story);
  const { area, side } = stand(page);
  await expect(side(1)).toHaveAttribute('aria-pressed', 'true');
  await side(2).click();
  await expect(area.getByRole('alert')).toContainText("Your vote wasn't saved.");
  await expect(side(1)).toHaveAttribute('aria-pressed', 'true');
});

test('the front page shows votes and comments only where there are some, with one request', async ({ page }) => {
  const service = await startService(page, { totals: { 'settled-story': [8, 2, 0], 'developing-story': [3, 1, 0] }, comments: [comment(7, 'Printed on the front page.')], top: { 'settled-story': { id: 7, name: 'Ben', body: 'Printed on the front page.', likes: 4 } } });
  await page.goto('');
  const [lead, card] = [page.locator('article', { hasText: 'developing sample' }), page.locator('article', { hasText: 'settled sample' })];
  await expect(card.locator('.tally')).toHaveText('10 votes');
  await expect(card.locator('.ends')).toContainText('Choose the first 80%');
  await expect(card.getByText('1 comment')).toBeVisible();
  await expect(card.getByText('liked by 4 readers')).toBeVisible();
  await card.getByRole('link', { name: 'Printed on the front page.' }).click();
  await expect(page).toHaveURL(/stories\/settled-story\/#comment-7$/);
  await page.goBack();
  // Nothing empty shows for the other story.
  await expect(lead.getByText('Be one of the first to vote.')).toBeVisible();
  await expect(lead.locator('.results')).toBeHidden();
  await expect(lead.locator('[data-top]')).toBeHidden();
  await expect(lead.getByText(/comment/)).toBeHidden();
  service.calls.length = 0;
  await page.reload();
  await expect(card.locator('.tally')).toHaveText('10 votes');
  expect(service.calls.filter(({ name }) => name === 'story_pulse')).toHaveLength(1);
});

test('after the quotes a reader can vote again, and every vote box on the page follows', async ({ page }) => {
  await startService(page);
  await page.goto('stories/settled-story/');
  const again = page.getByRole('region', { name: 'What do you think now?' });
  await again.getByRole('button', { name: 'Choose the second' }).click();
  await expect(stand(page).side(2)).toHaveAttribute('aria-pressed', 'true');
  await expect(stand(page).area.locator('.answer')).toHaveCount(2);
  // The quotes are right above this one, so it doesn't repeat them.
  await expect(again.locator('.answer')).toHaveCount(0);
  await stand(page).side(1).click();
  await expect(again.getByRole('button', { name: 'Choose the first' })).toHaveAttribute('aria-pressed', 'true');
});

test('a card without votes or comments leaves no gap for them', async ({ page }) => {
  await startService(page);
  await page.goto('');
  await expect(page.getByText('Be one of the first to vote.')).toBeVisible();
  const [news, past] = await Promise.all(['.news', '.past'].map((part) => page.locator('article', { hasText: 'settled sample' }).locator(part).evaluate((el) => [el.getBoundingClientRect().bottom, el.getBoundingClientRect().top])));
  expect(past![1]! - news![0]!).toBeLessThan(30);
});

test('voting on the front page swaps the quote for one from each side', async ({ page }) => {
  await startService(page);
  await page.goto('');
  const lead = page.locator('article.lead');
  await expect(lead.locator('blockquote:visible')).toHaveCount(1);
  await stand(page, 'developing-story').side(1).click();
  await expect(lead.locator('blockquote:visible')).toHaveCount(2);
  await expect(lead.locator('.answer .label')).toHaveText(['Matches your vote', 'The other side']);
  // Each quote leads to its place in the story, wherever the reader presses it.
  await lead.locator('.answer blockquote').first().click({ force: true });
  await expect(page).toHaveURL(/stories\/developing-story\/#r-/);
});

/** The samples have two stories, one short of a match. This adds votes on stories that show no question. */
const openMatches = async (page: Page, more: string[] = [], sides: Record<string, number> = {}) => {
  if (more.length) {
    await page.route('**/your-matches/', async (route) => {
      const response = await route.fetch();
      const added = more.map((id) => `{&quot;id&quot;:&quot;${id}&quot;,&quot;placed&quot;:[]},`).join('');
      await route.fulfill({ response, body: (await response.text()).replace('data-stories="[', `data-stories="[${added}`) });
    });
  }
  await page.addInitScript((votes) => { if (!localStorage.getItem('wisdom-sides')) localStorage.setItem('wisdom-sides', JSON.stringify(votes)); }, { ...Object.fromEntries(more.map((id) => [id, 1])), ...sides });
  await page.goto('your-matches/');
};
const question = (page: Page) => page.locator('.question').filter({ visible: true });

test('Your matches asks about one story at a time, and the faces that match light up', async ({ page }) => {
  await startService(page);
  await openMatches(page);
  await expect(question(page)).toHaveCount(1);
  await expect(question(page).getByRole('link', { name: 'Is this the developing sample?' })).toBeVisible();
  await expect(page.getByText('Story 1 of 2')).toBeVisible();
  await expect(page.locator('.answer')).toHaveText('Vote on 3 stories to see whose quotes match your views.');
  await expect(page.locator('.faces li')).toHaveCount(2);
  await expect(page.locator('.faces .lit')).toHaveCount(0);

  await stand(page, 'developing-story').side(1).click();
  await expect(page.locator('.faces .lit')).toHaveText('James Madison matches');
  await expect(page.locator('.answer')).toHaveText('Vote on 2 more stories to see whose quotes match your views.');
  // The next story takes the same place, and the keyboard goes along.
  await expect(question(page).getByRole('link', { name: 'Is this the settled sample?' })).toBeVisible();
  await expect(question(page)).toHaveCount(1);
  await expect(page.locator('#stand-settled-story')).toBeFocused();
  await expect(page.getByText('Story 2 of 2')).toBeVisible();
});

test('if the service is down, the box says that votes can\'t be shown', async ({ page }) => {
  await startService(page, { down: true });
  await page.goto('stories/settled-story/');
  await expect(page.locator('#stand-settled-story .invite')).toHaveText("We can't show votes right now.");
});

test('a story can be skipped and comes around again', async ({ page }) => {
  await startService(page);
  await openMatches(page);
  const skip = page.getByRole('button', { name: 'Skip this one' });
  await skip.click();
  await expect(question(page)).toContainText('settled sample');
  await skip.click();
  await expect(question(page)).toContainText('developing sample');
  await stand(page, 'developing-story').side(3).click();
  await expect(question(page)).toContainText('settled sample');
  // This is the only one left.
  await expect(skip).toBeHidden();
});

test('taking a vote back stays on the same story', async ({ page }) => {
  await startService(page);
  await openMatches(page, [], { 'developing-story': 1, 'settled-story': 2 });
  await page.getByText('Your votes (2)').click();
  await page.getByRole('button', { name: 'Change your vote: Is this the settled sample?' }).click();
  await expect(stand(page).side(2)).toHaveAttribute('aria-pressed', 'true');
  await stand(page).side(2).click();
  await expect(page.locator('.answer')).toHaveText('Vote on 2 more stories to see whose quotes match your views.');
  await page.waitForTimeout(900);
  await expect(question(page)).toContainText('settled sample');
});

test('the third vote brings the result, and more votes can follow', async ({ page }) => {
  await startService(page);
  await openMatches(page, ['third', 'fourth']);
  await stand(page, 'developing-story').side(1).click();
  await expect(page.locator('.answer')).toHaveText('After 3 votes, your best match is James Madison.');
  await expect(page.locator('.answer')).toBeFocused();
  await expect(question(page)).toHaveCount(0);
  const madison = page.locator('.people [data-person="james-madison"]');
  await expect(madison).toBeVisible();

  await page.getByRole('button', { name: 'Keep voting' }).click();
  await expect(question(page)).toContainText('settled sample');
  await expect(madison).toBeHidden();
  await page.getByRole('button', { name: 'See your matches' }).click();
  await expect(madison).toBeVisible();
  await expect(question(page)).toHaveCount(0);
});

test('nobody is listed when their quotes say nothing about the votes', async ({ page }) => {
  await startService(page);
  await openMatches(page, ['third', 'fourth', 'fifth']);
  await expect(page.locator('.answer')).toHaveText('No quotes here match your votes yet. Vote on more stories.');
  await expect(page.locator('.people li').filter({ visible: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Show everyone' })).toBeHidden();
});

test('the result comes into view on a small phone', async ({ page }) => {
  await startService(page);
  await page.setViewportSize({ width: 360, height: 640 });
  await openMatches(page, ['third', 'fourth']);
  await stand(page, 'developing-story').side(3).scrollIntoViewIfNeeded();
  await page.mouse.wheel(0, 200);
  await stand(page, 'developing-story').side(1).click();
  await expect(page.locator('.answer')).toHaveText('After 3 votes, your best match is James Madison.');
  await expect(page.locator('.answer')).toBeInViewport({ ratio: 1 });
  // Changing a vote from the list below brings its question back into view.
  await page.getByText('Your votes (1)').click();
  await page.getByRole('button', { name: 'Change your vote: Is this the developing sample?' }).click();
  await expect(stand(page, 'developing-story').side(1)).toBeInViewport({ ratio: 1 });
});

test('each match shows which quotes agree with the reader, and which do not', async ({ page }) => {
  await startService(page);
  await openMatches(page, ['third'], { 'settled-story': 1, 'developing-story': 1 });
  await expect(page.locator('.answer')).toHaveText('After 3 votes, your best match is James Madison.');
  await expect(page.getByRole('button', { name: 'Keep voting' })).toBeHidden();

  // The best match shows its quotes at once. The rest open when asked.
  const madison = page.locator('.people [data-person="james-madison"]');
  await expect(madison.locator('summary')).toHaveText('4 of 6 quotes match your votes Hide quotes', { useInnerText: true });
  await expect(madison.locator('.matching li:visible')).toHaveCount(4);
  await expect(madison.locator('.others li:visible')).toHaveCount(2);
  const quote = madison.locator('.matching li').first();
  await expect(quote.getByRole('link')).toHaveAttribute('href', '/wisdom-reprinted/stories/developing-story/#r-first');
  await expect(quote).toContainText('Is this the developing sample? You voted "Choose the first".');

  const voice = page.locator('.people [data-person="modern-voice"]');
  await expect(voice.locator('li:visible')).toHaveCount(0);
  await expect(voice.locator('.count')).toHaveText('0 of 2 quotes match your votes');
  await voice.getByText('See quotes').click();
  await expect(voice.locator('li:visible')).toHaveCount(2);
  await expect(voice.getByText('Quotes that match')).toBeHidden();
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.html}`))).toEqual([]);

  // On a phone, the quotes use the full width instead of the space beside the portrait.
  await page.setViewportSize({ width: 360, height: 740 });
  expect((await quote.boundingBox())!.width).toBeGreaterThan(270);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

  // Changing a vote moves the quotes to the other list and brings the result back.
  await page.getByText('Your votes (2)').click();
  await page.getByRole('button', { name: 'Change your vote: Is this the settled sample?' }).click();
  await stand(page, 'settled-story').side(2).click();
  await expect(voice.locator('.count')).toHaveText('1 of 2 quotes match your votes');
  await expect(voice.locator('.matching li:visible')).toHaveText(/Is this the settled sample\? You voted "Choose the second"\./);
});

test('votes kept on this device are said to be, once for the whole page', async ({ page }) => {
  await startService(page);
  await openMatches(page);
  const note = page.getByText('Your votes are saved on this device only.');
  await expect(note).toBeHidden();
  await stand(page, 'developing-story').side(1).click();
  await expect(note).toHaveText('Your votes are saved on this device only. Sign in to add them to the count.');
  await note.getByRole('link', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/account\/$/);
});

test('Your matches explains matching in its own words, and nothing else', async ({ page }) => {
  await startService(page);
  await openMatches(page);
  const how = page.getByRole('region', { name: 'How matching works' });
  await expect(how).toContainText('A quote matches when it is on the side you voted for.');
  await expect(how).toContainText('Nobody can say how these people would vote today.');
  await expect(page.getByText('Top comments get featured')).toHaveCount(0);
  await page.goto('about/');
  await expect(page.getByRole('main')).not.toContainText('If someone is quoted on both sides');
  await page.getByRole('main').getByRole('link', { name: 'Your matches' }).click();
  await expect(how).toBeInViewport();
});

test('on a phone the faces stay in view while voting', async ({ page }) => {
  await startService(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await openMatches(page);
  await expect(page.locator('.faces')).toBeInViewport({ ratio: 1 });
  await expect(stand(page, 'developing-story').side(3)).toBeInViewport({ ratio: 1 });
});

test('a member sees what their comments did and who answered', async ({ page }) => {
  await startService(page, { name: 'Anna', replies: [{ id: 9, story: 'settled-story', name: 'Ben', body: 'I disagree.' }] });
  await signedIn(page);
  await page.goto('your-matches/');
  const record = page.getByRole('region', { name: 'Your comments' });
  await expect(record.locator('[data-count="likes"]')).toHaveText('12');
  await expect(record.locator('[data-count="minds"]')).toHaveText('2');
  await expect(record.getByRole('link', { name: 'Ben: I disagree.' })).toHaveAttribute('href', '/wisdom-reprinted/stories/settled-story/#comment-9');
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`voting has no accessibility problems in ${colorScheme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await startService(page, { totals: { 'settled-story': [6, 3, 1], 'developing-story': [1, 4, 2] }, top: { 'settled-story': { id: 7, name: 'Ben', body: 'Good.', likes: 4 } } });
    for (const [path, id] of [['', 'developing-story'], ['your-matches/', 'settled-story']] as const) {
      await page.goto(path);
      await stand(page, id).side(1).click();
      await expect(stand(page, id).side(1)).toHaveAttribute('aria-pressed', 'true');
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.html}`))).toEqual([]);
    }
  });
}
