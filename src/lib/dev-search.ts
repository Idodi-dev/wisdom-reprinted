import { readFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';

const TYPES: Record<string, string> = { '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };

/**
 * The search files only exist after a build, so `npm run dev` has none of its own.
 * This serves the ones from the last build. Results are as old as that build.
 */
export function serveSearch(folder: string) {
  const root = resolve(folder);
  return async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const name = req.url?.split('?')[0]!.match(/^(?:\/wisdom-reprinted)?\/pagefind\/(.+)$/)?.[1];
    if (!name) return next();
    let body: Buffer;
    try {
      const file = resolve(join(root, decodeURIComponent(name)));
      if (!file.startsWith(root + sep)) return next();
      body = await readFile(file);
    } catch {
      return next();
    }
    res.setHeader('Content-Type', TYPES[extname(name)] ?? 'application/octet-stream');
    res.setHeader('Cache-Control', 'no-store');
    res.end(body);
  };
}
