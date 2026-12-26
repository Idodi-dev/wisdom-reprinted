import type { Page } from '@playwright/test';

/** What the stand-in service remembers. Tests can read it and change it at any time. */
export interface Service {
  /** Other readers' votes: quote id to [fits, total]. */
  scores: Record<string, [number, number]>;
  /** The signed-in person's votes. */
  mine: Record<string, boolean>;
  /** The signed-in person's public name, once they have joined. */
  name?: string;
  taken: string[];
  down: boolean;
  /** Milliseconds to wait before each answer. */
  delay: number;
  /** Every action asked for, in order. */
  calls: { name: string; args: any; signedIn: boolean }[];
}

const HEADERS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
const session = () => ({
  access_token: 'test-token', refresh_token: 'test-refresh', token_type: 'bearer', expires_in: 3600,
  expires_at: Math.floor(Date.now() / 1000) + 3600,
  user: { id: '00000000-0000-0000-0000-000000000001', aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-12-01T00:00:00Z' },
});

/** Answer everything the site would ask of the real service. */
export async function startService(page: Page, start: Partial<Service> = {}): Promise<Service> {
  const service: Service = { scores: {}, mine: {}, taken: [], down: false, delay: 0, calls: [], ...start };

  const score = (quote: string) => {
    const [fits, total] = service.scores[quote] ?? [0, 0];
    const mine = service.mine[quote];
    return { fits: fits + Number(mine === true), total: total + Number(mine !== undefined) };
  };
  const actions: Record<string, (args: any) => unknown> = {
    quote_scores: () => [...new Set([...Object.keys(service.scores), ...Object.keys(service.mine)])].map((quote) => ({ story: 'any', quote, ...score(quote) })),
    my_votes: () => Object.entries(service.mine).map(([quote, fits]) => ({ quote, fits })),
    my_account: () => (service.name ? [{ name: service.name, can_review: false, blocked: false }] : []),
    join_site: ({ p_name }) => {
      if (service.taken.includes(p_name)) throw new Error('name_taken');
      service.name = p_name;
    },
    cast_vote: ({ p_quote, p_fits }) => {
      if (!service.name) throw new Error('not_member');
      if (p_fits === null) delete service.mine[p_quote];
      else service.mine[p_quote] = p_fits;
      return [score(p_quote)];
    },
    delete_my_account: () => { delete service.name; service.mine = {}; },
  };

  await page.route('http://community.test/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const reply = (status: number, body: unknown) =>
      route.fulfill({ status, headers: HEADERS, contentType: 'application/json', body: body === undefined ? '' : JSON.stringify(body) });
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: HEADERS });
    const answer = structuredClone({ down: service.down });
    if (service.delay) await new Promise((done) => setTimeout(done, service.delay));
    if (answer.down) return route.fulfill({ status: 503, headers: HEADERS, body: '<h1>Paused</h1>' });

    if (url.pathname === '/auth/v1/authorize') {
      // Google's own page, which only asks yes or no here.
      const back = url.searchParams.get('redirect_to')!;
      return route.fulfill({ contentType: 'text/html', body: `<h1>Google</h1><a href="${back}?code=test-code">Yes</a> <a href="${back}?error=access_denied">No</a>` });
    }
    if (url.pathname === '/auth/v1/token') return reply(200, session());
    if (url.pathname.startsWith('/auth/v1/')) return reply(204, undefined);

    const name = url.pathname.split('/').at(-1)!;
    const args = request.postDataJSON();
    const signedIn = request.headers()['authorization'] === 'Bearer test-token';
    service.calls.push({ name, args, signedIn });
    if (!signedIn && name !== 'quote_scores') return reply(401, { code: '42501', message: `permission denied for function ${name}` });
    try {
      return await reply(200, actions[name]!(args) ?? null);
    } catch (error) {
      return reply(400, { code: 'P0001', message: (error as Error).message });
    }
  });
  return service;
}

/** Start with a sign-in already in the browser. */
export async function signedIn(page: Page) {
  await page.addInitScript((saved) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', 'yes');
    localStorage.setItem('wisdom-session', saved);
  }, JSON.stringify(session()));
}
