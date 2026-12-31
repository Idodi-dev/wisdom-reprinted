import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { expect, test } from 'vitest';
import { draftPage } from '../../scripts/draft-page.ts';

const site = () => {
  const dir = mkdtempSync(join(tmpdir(), 'draft-'));
  const files = {
    'stories/a-story/index.html': `<!doctype html><html lang="en"><head><title>A question? | Wisdom Reprinted</title><meta name="description" content="A court ruled on &#34;it&#34;."><link rel="canonical" href="https://live.example/">
      <link rel="stylesheet" href="/wisdom-reprinted/_astro/a.css"><script>let early;</script></head><body>
      <picture><source type="image/avif" srcset="/wisdom-reprinted/pictures/a.avif 800w"><img src="/wisdom-reprinted/pictures/a.jpg" srcset="/wisdom-reprinted/pictures/a-small.jpg 800w" alt=""></picture>
      <a href="/wisdom-reprinted/people/someone/">Someone</a> <a href="#news">The story</a> <a href="https://source.example/">Source</a>
      <section class="more wrap"><h2>More stories</h2><img src="/wisdom-reprinted/pictures/other.jpg"></section>
      <script type="module" src="/wisdom-reprinted/_astro/a.js"></script></body></html>`,
    '_astro/a.css': '@font-face{font-family:A;src:url(/wisdom-reprinted/_astro/a-latin-wght.woff2)}@font-face{font-family:A;src:url(/wisdom-reprinted/_astro/a-latin-ext-wght.woff2)}p{color:red}',
    '_astro/a-latin-wght.woff2': 'font',
    'pictures/a.jpg': 'photo',
  };
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), text);
  }
  return dir;
};
const base64 = (text: string) => Buffer.from(text).toString('base64');

test('everything the page needs is inside it', () => {
  const page = draftPage(site(), 'a-story');
  expect(page).toContain(`src="data:image/jpeg;base64,${base64('photo')}"`);
  expect(page).toContain(`url(data:font/woff2;base64,${base64('font')})`);
  expect(page).toContain('p{color:red}');
  // Nothing is left to load, and nothing can run.
  expect(page).not.toMatch(/<script|srcset|<link|["(]\/wisdom-reprinted\//);
});

test('the page says it is a draft and leads to the pull request', () => {
  const page = draftPage(site(), 'a-story', 'https://github.com/someone/project/pull/7');
  expect(page).toContain('<title>Draft: A question?</title>');
  expect(page).toContain("This version isn't on the site yet.");
  // The owner also approves the sentence that stands on the front page.
  expect(page).toContain('On the front page: A court ruled on &#34;it&#34;.');
  expect(page).toContain('href="https://github.com/someone/project/pull/7"');
});

test('only a GitHub address can be the pull request', () => {
  expect(() => draftPage(site(), 'a-story', 'https://github.com.evil.example/"><b>')).toThrow('GitHub');
});

test('links to the rest of the site go to the live site, and other stories are left out', () => {
  const page = draftPage(site(), 'a-story');
  expect(page).toContain('href="https://idodi-dev.github.io/wisdom-reprinted/people/someone/"');
  expect(page).toContain('href="#news"');
  expect(page).toContain('href="https://source.example/"');
  expect(page).not.toContain('More stories');
});
