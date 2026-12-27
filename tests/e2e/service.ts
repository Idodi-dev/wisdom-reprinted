import type { Page } from '@playwright/test';

export interface Comment {
  id: number;
  quote: string | null;
  parent: number | null;
  name: string | null;
  body: string | null;
  status: 'shown' | 'waiting' | 'hidden' | 'removed';
  mine: boolean;
  likes?: number;
  liked?: boolean;
  minds?: number;
  credited?: boolean;
}
type Side = 1 | 2 | 3;
/** A comment about the story by another reader, already showing. */
export const comment = (id: number, body: string, extra: Partial<Comment> = {}): Comment =>
  ({ id, quote: null, parent: null, name: 'Ben', body, status: 'shown', mine: false, ...extra });

/** What the stand-in service remembers. Tests can read it and change it at any time. */
export interface Service {
  /** Other readers' votes: quote id to [fits, total]. */
  scores: Record<string, [number, number]>;
  /** The signed-in person's votes. */
  mine: Record<string, boolean>;
  /** Other readers' sides: story id to [side 1, side 2, both]. */
  totals: Record<string, [number, number, number]>;
  /** The signed-in person's sides. */
  sides: Record<string, Side>;
  /** The best liked comment on each story, for the front page. */
  top: Record<string, { id: number; name: string; body: string; likes: number }>;
  replies: { id: number; story: string; name: string; body: string }[];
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
  /** The owner's switches, and the messages people sent. */
  switches: { comments: boolean; votes: boolean; joining: boolean; hold: boolean };
  messages: { id: number; body: string; reply_to: string | null }[];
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
  const service: Service = { scores: {}, mine: {}, totals: {}, sides: {}, top: {}, replies: [], taken: [], comments: [], approved: false, cleared: [], canReview: false, queue: [], down: false, delay: 0, switches: { comments: true, votes: true, joining: true, hold: false }, messages: [], calls: [], ...start };

  const score = (quote: string) => {
    const [fits, total] = service.scores[quote] ?? [0, 0];
    const mine = service.mine[quote];
    return { fits: fits + Number(mine === true), total: total + Number(mine !== undefined) };
  };
  const totals = (story: string) => {
    const [side1, side2, both] = service.totals[story] ?? [0, 0, 0];
    const mine = service.sides[story];
    return { side1: side1 + Number(mine === 1), side2: side2 + Number(mine === 2), both: both + Number(mine === 3) };
  };
  const others = (id: number) => service.comments.find((item) => item.id === id && !item.mine)!;
  const actions: Record<string, (args: any) => unknown> = {
    quote_scores: () => [...new Set([...Object.keys(service.scores), ...Object.keys(service.mine)])].map((quote) => ({ story: 'any', quote, ...score(quote) })),
    my_votes: () => Object.entries(service.mine).map(([quote, fits]) => ({ quote, fits })),
    my_account: () => (service.name ? [{ name: service.name, can_review: service.canReview, blocked: false }] : []),
    join_site: ({ p_name }) => {
      if (!service.switches.joining) throw new Error('joining_paused');
      if (service.taken.includes(p_name)) throw new Error('name_taken');
      service.name = p_name;
    },
    cast_vote: ({ p_quote, p_fits }) => {
      if (!service.name) throw new Error('not_member');
      if (p_fits === null) delete service.mine[p_quote];
      else service.mine[p_quote] = p_fits;
      return [score(p_quote)];
    },
    story_pulse: () => [...new Set(['settled-story', 'developing-story', ...Object.keys(service.totals)])].map((story) => ({
      story, ...totals(story), comments: story === 'settled-story' ? service.comments.filter((item) => item.status === 'shown').length : 0,
      top_id: service.top[story]?.id ?? null, top_name: service.top[story]?.name ?? null, top_body: service.top[story]?.body ?? null, top_likes: service.top[story]?.likes ?? null,
    })),
    my_sides: () => Object.entries(service.sides).map(([story, side]) => ({ story, side })),
    pick_side: ({ p_story, p_side }) => {
      if (!service.name) throw new Error('not_member');
      if (!service.switches.votes) throw new Error('votes_paused');
      if (p_side === null) delete service.sides[p_story];
      else service.sides[p_story] = p_side;
      return [totals(p_story)];
    },
    // Ten threads at a time, or the whole of one, as the real service does it.
    story_thread: ({ p_order = 'top', p_skip = 0, p_around = null }) => {
      const above = (item: Comment) => service.comments.find(({ id }) => id === item.parent);
      const root = (item: Comment): Comment => (above(item) ? root(above(item)!) : item);
      const depth = (item: Comment): number => (above(item) ? 1 + depth(above(item)!) : 0);
      const talks = service.comments.filter((item) => !above(item)).map((top) => {
        const under = service.comments.filter((item) => item !== top && root(item) === top);
        return { top, under, pull: p_order === 'new' ? 0 : (top.likes ?? 0) + 3 * (top.minds ?? 0) + under.length };
      }).sort((a, b) => b.pull - a.pull || b.top.id - a.top.id);
      const asked = p_around === null ? talks.slice(p_skip, p_skip + 10) : talks.filter(({ top, under }) => [top, ...under].some(({ id }) => id === p_around));
      return asked.flatMap(({ top, under }) => [top, ...under.slice(0, p_around === null ? 60 : 900)].map((item) => (
        { likes: 0, liked: false, minds: 0, credited: false, ...item, depth: depth(item), posted: '2026-12-20T15:00:00Z', threads: talks.length, below: under.length })));
    },
    quote_talk: () => [...new Set(service.comments.map(({ quote }) => quote))].filter(Boolean).map((quote) => ({ quote, total: service.comments.filter((item) => item.quote === quote && item.status === 'shown').length })),
    send_message: ({ p_body, p_reply_to }) => {
      if (p_reply_to && !p_reply_to.includes('@')) throw new Error('bad_email');
      service.messages.push({ id: service.messages.length + 1, body: p_body, reply_to: p_reply_to });
    },
    overview: () => {
      if (!service.canReview) throw new Error('not_reviewer');
      const waiting = service.queue.filter(({ reason }) => reason === 'new').length;
      return [{ ...service.switches, waiting, reported: service.queue.length - waiting, messages: service.messages.length, members: 1200, new_members: 14, new_comments: 9, space: 31 }];
    },
    set_switch: ({ p_name, p_on }) => { service.switches[p_name as keyof Service['switches']] = p_on; },
    read_messages: () => service.messages.map((item) => ({ ...item, sent: '2026-12-20T15:00:00Z' })),
    clear_message: ({ p_id }) => { service.messages = service.messages.filter(({ id }) => id !== p_id); },
    review_comments: ({ p_ids }) => {
      const before = service.queue.length;
      service.queue = service.queue.filter(({ id }) => !p_ids.includes(id));
      return before - service.queue.length;
    },
    like_comment: ({ p_id, p_like }) => {
      if (!service.name) throw new Error('not_member');
      const item = others(p_id);
      item.likes = (item.likes ?? 0) + (p_like ? 1 : -1);
      item.liked = p_like;
      return item.likes;
    },
    credit_comment: ({ p_id, p_side }) => {
      Object.assign(others(p_id), { minds: (others(p_id).minds ?? 0) + 1, credited: true });
      service.sides['settled-story'] = p_side;
    },
    my_record: () => [{ comments: service.comments.filter((item) => item.mine).length, likes: 12, minds: 2 }],
    my_replies: () => service.replies.map((item) => ({ ...item, posted: '2026-12-20T15:00:00Z' })),
    add_comment: ({ p_quote, p_parent, p_body }) => {
      if (!service.name) throw new Error('not_member');
      if (!service.switches.comments) throw new Error('comments_paused');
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
    delete_my_account: () => { delete service.name; service.mine = {}; service.sides = {}; },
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
    if (!signedIn && !['quote_scores', 'story_pulse', 'story_thread', 'quote_talk', 'send_message'].includes(name)) return reply(401, { code: '42501', message: `permission denied for function ${name}` });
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
