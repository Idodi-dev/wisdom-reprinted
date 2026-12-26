import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { serveSearch } from '../../src/lib/dev-search.ts';

let folder: string;
let server: Server;
const get = (path: string) => fetch(`http://localhost:${(server.address() as AddressInfo).port}${path}`);

beforeAll(async () => {
  folder = mkdtempSync(join(tmpdir(), 'dev-search-'));
  mkdirSync(join(folder, 'pagefind'));
  writeFileSync(join(folder, 'pagefind', 'pagefind.js'), 'export {};');
  writeFileSync(join(folder, 'secret.txt'), 'private');
  const serve = serveSearch(join(folder, 'pagefind'));
  server = createServer((req, res) => serve(req, res, () => { res.statusCode = 404; res.end('passed on'); }));
  await new Promise<void>((done) => server.listen(0, 'localhost', done));
});
afterAll(() => { server.close(); rmSync(folder, { recursive: true }); });

test('the working copy serves the search files from the last build', async () => {
  for (const path of ['/wisdom-reprinted/pagefind/pagefind.js?ts=1', '/pagefind/pagefind.js']) {
    const response = await get(path);
    expect(response.status).toBe(200);
    // Browsers refuse to run a module sent as any other type.
    expect(response.headers.get('content-type')).toContain('text/javascript');
    expect(await response.text()).toBe('export {};');
  }
});

test('anything else is passed on, and nothing outside the search folder is served', async () => {
  for (const path of ['/wisdom-reprinted/', '/pagefind/missing.js', '/pagefind/', '/pagefind/..%2Fsecret.txt', '/pagefind/%E0%A4%A']) {
    expect(await (await get(path)).text(), path).toBe('passed on');
  }
});
