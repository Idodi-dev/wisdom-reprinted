import { afterEach, beforeAll, expect, test, vi } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { communityConfig } from '../../src/lib/community/config.ts';

let api: typeof import('../../src/lib/community/api.ts');
beforeAll(async () => {
  vi.stubEnv('PUBLIC_COMMUNITY_URL', 'https://service.example');
  vi.stubEnv('PUBLIC_COMMUNITY_KEY', 'public-key');
  // The settings are read once, when the module loads.
  vi.resetModules();
  api = await import('../../src/lib/community/api.ts');
});
afterEach(() => vi.unstubAllGlobals());

const answer = (body: string, status = 200) => {
  const fetch = vi.fn(async () => new Response(status === 204 ? null : body, { status }));
  vi.stubGlobal('fetch', fetch);
  return fetch;
};
const codeOf = (promise: Promise<unknown>) => promise.then(() => 'no error', (error) => error.code);

test('the community parts are off unless both settings are there', () => {
  expect(communityConfig(undefined, undefined)).toBeUndefined();
  expect(communityConfig('https://service.example', ' ')).toBeUndefined();
  expect(communityConfig('', 'key')).toBeUndefined();
  expect(communityConfig('https://service.example/', 'key')).toEqual({ url: 'https://service.example', key: 'key' });
});

test('a call goes to the named action and returns its answer', async () => {
  const fetch = answer('[{"fits":1,"total":2}]');
  expect(await api.call('quote_scores', { p_story: 'a' })).toEqual([{ fits: 1, total: 2 }]);
  const [url, options] = fetch.mock.calls[0] as unknown as [string, RequestInit];
  expect(url).toBe('https://service.example/rest/v1/rpc/quote_scores');
  expect(options.body).toBe('{"p_story":"a"}');
  expect(options.headers).toMatchObject({ apikey: 'public-key' });
  answer('', 204);
  expect(await api.call('delete_my_account')).toBeUndefined();
});

test('problems the reader can act on keep their code', async () => {
  answer('{"code":"P0001","message":"name_taken"}', 400);
  expect(await codeOf(api.call('join_site'))).toBe('name_taken');
  answer('{"code":"42501","message":"permission denied for function cast_vote"}', 401);
  expect(await codeOf(api.call('cast_vote'))).toBe('not_signed_in');
});

test('everything else means the service is unavailable', async () => {
  for (const [body, status] of [['<h1>Paused</h1>', 540], ['<h1>Sign in to this wifi</h1>', 200], ['{"message":"surprise"}', 500]] as const) {
    answer(body, status);
    expect(await codeOf(api.call('quote_scores')), body).toBe('unavailable');
  }
  vi.stubGlobal('fetch', async () => { throw new TypeError('Failed to fetch'); });
  expect(await codeOf(api.call('quote_scores'))).toBe('unavailable');
});

test('a service that never answers counts as unavailable', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('fetch', (_: string, { signal }: RequestInit) =>
    new Promise((_, reject) => signal!.addEventListener('abort', () => reject(signal!.reason))));
  const code = codeOf(api.call('quote_scores'));
  await vi.advanceTimersByTimeAsync(8_000);
  expect(await code).toBe('unavailable');
  vi.useRealTimers();
});

test('every problem the database can raise has its own sentence', () => {
  const sql = readdirSync('supabase/migrations').map((file) => readFileSync(`supabase/migrations/${file}`, 'utf8')).join();
  const codes = [...new Set([...sql.matchAll(/raise exception '(\w+)'/g)].map((match) => match[1]!))];
  expect(codes.length).toBeGreaterThan(5);
  const sentences = [...codes, 'unavailable'].map(api.message);
  expect(new Set(sentences).size).toBe(sentences.length);
});
