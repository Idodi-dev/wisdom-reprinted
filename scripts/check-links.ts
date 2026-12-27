import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

const decode = (text: string) => text.replaceAll('&quot;', '"').replaceAll('&#38;', '&').replaceAll('&amp;', '&');

/** Every link or file reference in the built site that leads nowhere. Outside links are not checked. */
export function brokenLinks(distDir: string, base: string): { page: string; link: string }[] {
  const pages = new Map<string, { html: string; ids: Set<string> }>();
  for (const name of readdirSync(distDir, { recursive: true, encoding: 'utf8' })) {
    if (!name.endsWith('.html')) continue;
    // Scripts and templates can hold text that only looks like a link.
    const html = readFileSync(join(distDir, name), 'utf8').replace(/(<script\b[^>]*>)[\s\S]*?<\/script>/g, '$1');
    pages.set(name.split(sep).join('/'), { html, ids: new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => decode(m[1]!))) });
  }

  const works = (page: string, link: string): boolean => {
    const [address = '', anchor] = link.split('#');
    const path = address.split('?')[0]!;
    let target = page;
    if (path) {
      if (!path.startsWith(`${base}/`)) return false;
      const file = join(distDir, decodeURI(path.slice(base.length)));
      if (!existsSync(file)) return false;
      target = relative(distDir, statSync(file).isDirectory() ? join(file, 'index.html') : file).split(sep).join('/');
      if (statSync(file).isDirectory() && !pages.has(target)) return false;
    }
    return !anchor || !!pages.get(target)?.ids.has(decodeURIComponent(anchor));
  };

  return [...pages].flatMap(([page, { html }]) =>
    [...html.matchAll(/\s(?:href|src)="([^"]*)"/g)]
      .map((match) => decode(match[1]!))
      .filter((link) => !/^[a-z][a-z+.-]*:/i.test(link) && !works(page, link))
      .map((link) => ({ page, link })),
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const broken = brokenLinks(process.argv[2] ?? 'dist', '/wisdom-reprinted');
  for (const { page, link } of broken) console.log(`BROKEN ${link} on ${page}`);
  console.log(`Links inside the site checked: ${broken.length} broken.`);
  process.exitCode = broken.length > 0 ? 1 : 0;
}
