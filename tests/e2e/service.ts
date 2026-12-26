import type { Page } from '@playwright/test';

export interface Comment {
  id: number;
  quote: string | null;
  parent: number | null;
  name: string | null;
  body: string | null;
  status: 'shown' | 'waiting' | 'hidden' | 'removed';
  mine: boolean;
}
/** A comment by another reader, already showing under the first quote. */
export const comment = (id: number, body: string, extra: Partial<Comment> = {}): Comment =>
  ({ id, quote: 'first', parent: null, name: 'Ben', body, status: 'shown', mine: false, ...extra });

/** What the stand-in service remembers. Tests can read it and change it at any time. */
export interface Service {
  /** Other readers' votes: quote id to [fits, total]. */
  scores: Record<string, [number, number]>;
  /** The signed-in person's votes. */
  mine: Record<string, boolean>;
  /** The signed-in person's public name, once they have joined. */
  name?: string;
  taken: string[];
  comments: Comment[];
  /** Whether the signed-in person's first comment has been approved. */
  approved: boolean;
  /** Comments the owner has cleared, which reports can't hide. */
  cleared: number[];
  down: boolean;
  /** Actions that fail while the rest of the service works. */
  failing?: string[];
  /** Whether the signed-in person owns the site, and what is waiting for them. */
  canReview: boolean;
  queue: { id: number; story: string; quote: string | null; name: string; body: string; reason: 'new' | 'reported' | 'blocked' }[];
  /** Milliseconds to wait before each answer. */
  delay: number;
  /** Every action asked for, in order. */
  calls: { name: string; args: any; signedIn: boolean }[];
}

const HEADERS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
const session = (expired = false) => ({
  access_token: 'test-token', refresh_token: 'test-refresh', token_type: 'bearer', expires_in: 3600,
  expires_at: Math.floor(Date.now() / 1000) + (expired ? -60 : 3600),
  user: { id: '00000000-0000-0000-0000-000000000001', aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-12-01T00:00:00Z' },
});

/** Answer everything the site would ask of the real service. */
export async function startService(page: Page, start: Partial<Service> = {}): Promise<Service> {
  const service: Service = { scores: {}, mine: {}, taken: [], comments: [], approved: false, cleared: [], canReview: false, queue: [], down: false, delay: 0, calls: [], ...start };

  const score = (quote: string) => {
    const [fits, total] = service.scores[quote] ?? [0, 0];
    const mine = service.mine[quote];
    return { fits: fits + Number(mine === true), total: total + Number(mine !== undefined) };
  };
  const actions: Record<string, (args: any) => unknown> = {
    quote_scores: () => [...new Set([...Object.keys(service.scores), ...Object.keys(service.mine)])].map((quote) => ({ story: 'any', quote, ...score(quote) })),
    my_votes: () => Object.entries(service.mine).map(([quote, fits]) => ({ quote, fits })),
    my_account: () => (service.name ? [{ name: service.name, can_review: service.canReview, blocked: false }] : []),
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
    comment_counts: () => [...new Set(service.comments.map((item) => item.quote))].map((quote) => ({ quote, total: service.comments.filter((item) => item.quote === quote && item.status === 'shown').length })),
    list_comments: ({ p_quote = null }) => service.comments.filter((item) => item.quote === p_quote)
      .sort((a, b) => (a.parent ?? a.id) - (b.parent ?? b.id) || a.id - b.id)
      .map(({ quote, ...item }) => ({ ...item, posted: '2026-12-20T15:00:00Z' })),
    add_comment: ({ p_quote, p_parent, p_body }) => {
      if (!service.name) throw new Error('not_member');
      const status = service.approved ? 'shown' : 'waiting';
      service.comments.push({ id: 100 + service.comments.length, quote: p_quote, parent: p_parent, name: service.name, body: p_body, status, mine: true });
      return status;
    },
    remove_my_comment: ({ p_id }) => { service.comments = service.comments.filter((item) => item.id !== p_id); },
    report_comment: ({ p_id }) => {
      if (service.cleared.includes(p_id)) return 'kept';
      service.comments = service.comments.filter((item) => item.id !== p_id);
      return 'hidden';
    },
    review_queue: () => {
      if (!service.canReview) throw new Error('not_reviewer');
      return service.queue.map((item) => ({ ...item, posted: '2026-12-20T15:00:00Z' }));
    },
    review_comment: ({ p_id, p_decision }) => {
      const { name } = service.queue.find((item) => item.id === p_id)!;
      service.queue = service.queue.filter((item) => item.id !== p_id && !(p_decision === 'block' && item.name === name));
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
    if (service.failing?.includes(name)) return reply(503, { message: 'busy' });
    if (!signedIn && !['quote_scores', 'comment_counts', 'list_comments'].includes(name)) return reply(401, { code: '42501', message: `permission denied for function ${name}` });
    try {
      return await reply(200, actions[name]!(args) ?? null);
    } catch (error) {
      return reply(400, { code: 'P0001', message: (error as Error).message });
    }
  });
  return service;
}

/** Start with a sign-in already in the browser. */
export async function signedIn(page: Page, { expired = false } = {}) {
  await page.addInitScript((saved) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', 'yes');
    localStorage.setItem('wisdom-session', saved);
  }, JSON.stringify(session(expired)));
}
