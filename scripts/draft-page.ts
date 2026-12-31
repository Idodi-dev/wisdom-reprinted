import { execSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

// Makes one file that shows a draft story exactly as the site would, so the owner can read it before it goes live.
// Usage: npm run draft -- <story id> [address of the pull request]
const BASE = '/wisdom-reprinted/';
const LIVE = `https://idodi-dev.github.io${BASE}`;
const TYPES: Record<string, string> = { '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };

const STYLE = `
  .draft { margin: 0; padding: 0.75rem 1rem; background: var(--mark); color: var(--ink); text-align: center; line-height: 1.5; }
  .draft p { max-width: 48rem; margin-inline: auto; }
  .draft a { color: inherit; font-weight: 700; }
  /* Menus, comments and quote votes can't work in a single file, and there are no votes to show. */
  nav[aria-label="Main"], .menu-button, .talk, .again, .fit, .discuss, .now, .stand .state, .parts li:has([href="#discussion"]) { display: none !important; }
  .stand button { cursor: default; }`;

/** A story page from the built site as one file, with its pictures, letters and colors inside. */
export function draftPage(site: string, id: string, pullRequest?: string): string {
  if (pullRequest && !/^https:\/\/github\.com\/[\w./-]+$/.test(pullRequest)) throw new Error('The pull request has to be a GitHub address.');
  const file = (path: string) => join(site, path.slice(BASE.length));
  const inside = (path: string) => `data:${TYPES[extname(path)]};base64,${readFileSync(file(path)).toString('base64')}`;
  const styles = (path: string) => readFileSync(file(path), 'utf8')
    // The basic Latin letters are enough. Anything rarer uses the reader's own font.
    .replace(/@font-face\s*\{[^}]*\}/g, (font) => (/-latin-(?!ext)/.test(font) ? font : ''))
    .replace(/url\((\/[^)]+)\)/g, (_, path) => `url(${inside(path)})`);
  const page = readFileSync(join(site, 'stories', id, 'index.html'), 'utf8');
  const card = /<meta name="description" content="([^"]*)"/.exec(page)?.[1];
  const note = `<aside class="draft" aria-label="About this draft"><p><strong>Draft.</strong> This version isn't on the site yet. Votes and comments don't work here.${
    pullRequest ? ` <a href="${pullRequest}">Publish or reject it on GitHub</a>` : ''}</p>${card ? `<p>On the front page: ${card}</p>` : ''}</aside>`;

  return page
    .replace(/<script\b[\s\S]*?<\/script>/g, '')
    .replace(/<section class="more[\s\S]*?<\/section>/, '')
    .replace(/<source\b[^>]*>|<link rel="canonical"[^>]*>|<meta (?:property="og:|name="twitter:)[^>]*>/g, '')
    .replace(/<link rel="stylesheet" href="([^"]+)"[^>]*>/g, (_, path) => `<style>${styles(path)}</style>`)
    .replace(/ srcset="[^"]*"/g, '')
    .replace(/ src="(\/[^"]+)"/g, (_, path) => ` src="${inside(path)}"`)
    .replaceAll(` href="${BASE}`, ` href="${LIVE}`)
    .replace(/<button(?=[^>]* data-side=)/g, '<button disabled')
    .replace(/<html\b/, '<html data-js')
    .replace(/<title>(.*?)(?: \| Wisdom Reprinted)?<\/title>/, (_, title) => `<title>Draft: ${title}</title>
      <meta name="claude:search" content="A draft news story for the owner to read before it is published. It shows the story as the site would, with its sources and the quotes on each side." />
      <meta name="robots" content="noindex" />`)
    .replace('</head>', () => `<style>${STYLE}</style></head>`)
    .replace(/<body[^>]*>\s*(?:<a class="skip"[^>]*>[^<]*<\/a>)?/, (top) => top + note);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [id = '', pullRequest] = process.argv.slice(2);
  if (!/^[a-z0-9-]+$/.test(id) || !existsSync(`${process.env.CONTENT_DIR ?? 'content'}/stories/${id}.yaml`)) {
    throw new Error('Say which story, such as: npm run draft -- who-decides-war');
  }
  // The address only makes the voting box appear. Nothing answers there.
  execSync('npx astro build --outDir .drafts/site', {
    stdio: ['ignore', 'ignore', 'inherit'],
    env: { ...process.env, PUBLIC_COMMUNITY_URL: 'https://draft.invalid', PUBLIC_COMMUNITY_KEY: 'draft' },
  });
  writeFileSync(`.drafts/${id}.html`, draftPage('.drafts/site', id, pullRequest));
  console.log(`Draft page: .drafts/${id}.html`);
}
