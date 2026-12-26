import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { expect, test } from 'vitest';
import { brokenLinks } from '../../scripts/check-links.ts';

const site = (files: Record<string, string>) => {
  const dir = mkdtempSync(join(tmpdir(), 'links-'));
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), text);
  }
  return dir;
};

test('working links are left alone', () => {
  const dir = site({
    'index.html': `<a href="/base/a/#here">A</a> <a href="/base/a/?story=x&amp;y=z#here">A</a> <a href="https://other.example/gone">Out</a>
      <link href="/base/style.css"><script>const html = '<a href="{{ url }}">';</script>`,
    'a/index.html': '<h2 id="here">Here</h2> <a href="#here">Up</a> <a href="/base/">Home</a>',
    'style.css': '',
  });
  expect(brokenLinks(dir, '/base')).toEqual([]);
});

test('a missing page, a missing anchor, a missing file and a link without the base are reported', () => {
  const dir = site({
    'index.html': '<a href="/base/gone/">1</a> <a href="/base/a/#gone">2</a> <a href="/a/">3</a> <a href="#gone">4</a> <img src="/base/gone.png">',
    'a/index.html': '<p id="here">A</p>',
  });
  expect(brokenLinks(dir, '/base')).toEqual(
    ['/base/gone/', '/base/a/#gone', '/a/', '#gone', '/base/gone.png'].map((link) => ({ page: 'index.html', link })),
  );
});
