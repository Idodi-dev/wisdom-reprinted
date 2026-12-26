import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { openDatabase } from '../tests/unit/database.ts';

// The whole site on this computer, with votes, accounts and comments that work.
// It runs the real database rules in memory. Only Google's sign-in page is pretend.
// Nothing leaves this computer, and stopping it forgets everything.
const PORT = Number(process.env.PORT ?? 4402);
const HOME = `http://localhost:${PORT}`;
// Each demo has its own folder, so starting a second one never changes the first.
const FOLDER = `.demo-${PORT}`;
const SITE = resolve(FOLDER);
const SCORES = `${FOLDER}-scores.json`;
const STORY = 'who-decides-war';

const db = await openDatabase();

// Sample readers, votes and comments, so there is something to see.
const readers: string[] = [];
for (let i = 1; i <= 24; i++) readers.push(await db.member(`Sample Reader ${i}`));
const VOTES = {
  'madison-question-of-war': [14, 24], 'hamilton-exclusive-province': [5, 6], 'jefferson-dog-of-war': [15, 20], 'lincoln-no-one-man': [22, 24],
  'roosevelt-rattlesnake': [11, 20], 'lincoln-public-necessity': [16, 18],
};
for (const [quote, [fits, total]] of Object.entries(VOTES)) {
  for (let i = 0; i < total!; i++) await db.as(readers[i]!, 'select * from cast_vote($1, $2, $3)', [STORY, quote, i < fits!]);
}
const [owner, regular] = [await db.member('The Owner'), await db.member('Regular Member')];
await db.admin('update private.members set can_review = true where user_id = $1', [owner]);
await db.admin('update private.members set approved = true where user_id = any($1)', [[regular, ...readers.slice(0, 5)]]);

// How 24 sample readers split on each story: side 1, side 2, both have a point.
const SIDES: Record<string, [number, number, number]> = {
  'who-decides-war': [15, 5, 4], 'fake-political-videos': [12, 8, 4], 'ten-commandments-in-schools': [8, 13, 3], 'government-secrets': [14, 4, 6],
  'national-debt': [6, 12, 6], 'ai-training-permission': [6, 14, 4], 'billionaire-tax': [10, 11, 3], 'ftc-removal-ruling': [9, 12, 3],
};
for (const [story, split] of Object.entries(SIDES)) {
  const picks = split.flatMap((count, i) => Array<number>(count).fill(i + 1));
  for (const [i, side] of picks.entries()) await db.as(readers[(i * 7) % 24]!, 'select * from pick_side($1, $2)', [story, side]);
}
/** Post a sample comment, some hours ago, liked by the first few readers other than its writer. */
async function say(user: string, story: string, body: string, { likes = 0, hours = 1, parent = null as number | null, quote = null as string | null } = {}) {
  await db.as(user, 'select add_comment($1, $2, $3, $4)', [story, quote, parent, body]);
  const id = Number((await db.admin('select max(id) as id from private.comments'))[0].id);
  await db.admin('update private.comments set posted = now() - make_interval(hours => $2) where id = $1', [id, hours]);
  for (const fan of readers.filter((reader) => reader !== user).slice(0, likes)) await db.as(fan, 'select like_comment($1, true)', [id]);
  return id;
}
const [a, b, c, d, e] = readers as [string, string, string, string, string];
const war = await say(a, STORY, "If Congress won't vote on a war that has lasted since February, that is a choice too. I'd rather they had to put their names on it.", { likes: 14, hours: 20 });
const answer = await say(b, STORY, 'Fair, but the first strikes were over in hours. No vote could have happened in time.', { likes: 6, hours: 18, parent: war });
await say(a, STORY, "That covers the first week. It doesn't cover the ten months after it.", { likes: 9, hours: 17, parent: answer });
const lincoln = await say(c, STORY, 'Lincoln wrote this about a war he criticized in Congress, so he had a side too. I think the point still holds.', { likes: 5, hours: 9, quote: 'lincoln-no-one-man' });
await say(d, STORY, 'And in 1861 he acted first and asked Congress later. The other side quotes him on that.', { likes: 7, hours: 8, parent: lincoln });
await say(e, STORY, 'Does it matter how long the fighting lasts, or only who started it?', { hours: 2 });
for (const reader of [readers[23]!, readers[22]!]) {
  const [{ side }] = await db.as(reader, 'select side from my_sides() where story = $1', [STORY]);
  await db.as(reader, 'select credit_comment($1, $2)', [answer, side === 2 ? 3 : 2]);
}
await say(b, 'national-debt', "Borrowing to build something is different from borrowing to pay last year's bills. I'd like to see the two listed separately.", { likes: 11, hours: 30 });
await say(c, 'ai-training-permission', "I learned to write by reading other people too, but I can't read a million articles in a day. The scale changes the question.", { likes: 12, hours: 40 });
await say(d, 'fake-political-videos', 'A label costs the maker nothing. Believing a fake the week before an election costs everyone something.', { likes: 8, hours: 26 });
await say(e, 'billionaire-tax', 'A one-time tax pays a one-time bill. Health care is a bill every year.', { likes: 4, hours: 50 });
await say(regular, STORY, 'I care less about who starts it than about who can end it.', { likes: 3, hours: 5 });
await db.as(a, 'select add_comment($1, null, $2, $3)', [STORY, Number((await db.admin('select max(id) as id from private.comments'))[0].id), 'Same here. That is the part nobody has settled.']);
await db.as(readers[9]!, 'select add_comment($1, null, null, $2)', [STORY, 'This is my first comment, so it waits for the owner to review it.']);

const people: Record<string, { label: string; id?: string }> = {
  owner: { label: 'The Owner, who reviews comments', id: owner },
  regular: { label: 'Regular Member, whose comments appear right away', id: regular },
  new: { label: 'Somebody new, who still has to choose a name' },
};

writeFileSync(SCORES, JSON.stringify(await db.as(null, 'select * from quote_scores()')));
console.log('Building the site...');
execSync(`npx astro build --outDir ${FOLDER} && npx pagefind --site ${FOLDER}`, {
  stdio: ['ignore', 'ignore', 'inherit'],
  env: { ...process.env, SCORES_FILE: SCORES, PUBLIC_COMMUNITY_URL: HOME, PUBLIC_COMMUNITY_KEY: 'demo' },
});

const BANNER = '<p style="margin:0;padding:.4rem 1rem;background:#2b2118;color:#fff;text-align:center;font:600 .875rem/1.4 sans-serif">Demo on this computer. The readers, votes and comments are samples.</p>';
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.xml': 'application/xml',
};
interface Answer { status: number; type?: string; body?: string | Buffer; to?: string }
const json = (status: number, body: unknown): Answer => ({ status, type: 'application/json', body: JSON.stringify(body) });
const html = (body: string): Answer => ({ status: 200, type: TYPES['.html'], body });

/** The page that stands in for Google. */
const signInPage = (back: string) => html(`<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>Demo sign-in</title>
<body style="max-width:32rem;margin:4rem auto;padding:0 1rem;font:1.125rem/1.6 sans-serif"><h1>Demo sign-in</h1><p>This stands in for Google. Who would you like to be?</p>
<ul>${Object.entries(people).map(([key, { label }]) => `<li><a href="${back}?code=${key}">${label}</a></li>`).join('')}</ul><p><a href="${back}?error=access_denied">Cancel</a></p>`);

const session = (id: string) => ({
  access_token: id, refresh_token: id, token_type: 'bearer', expires_in: 86_400, expires_at: Math.floor(Date.now() / 1000) + 86_400,
  user: { id, aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() },
});
const exists = async (id: string | undefined) => (await db.admin('select from auth.users where id = $1', [id ?? null])).length > 0;

async function signIn(url: URL, body: any): Promise<Answer> {
  if (url.pathname.endsWith('/authorize')) {
    const back = url.searchParams.get('redirect_to');
    return back === `${HOME}/wisdom-reprinted/account/` ? signInPage(back) : json(400, { message: 'bad return address' });
  }
  if (!url.pathname.endsWith('/token')) return { status: 204 };
  if (body.refresh_token) return (await exists(body.refresh_token)) ? json(200, session(body.refresh_token)) : json(400, { message: 'gone' });
  const person = people[body.auth_code];
  if (!person) return json(400, { message: 'no such person' });
  if (!(await exists(person.id))) person.id = await db.signUp(`${randomUUID()}@example.com`);
  return json(200, session(person.id!));
}

/** Run a named action the way the real service does: one transaction, as the person asking. */
async function act(name: string, args: Record<string, unknown>, user: string | null): Promise<Answer> {
  const [action] = await db.admin(`select proretset as list, prorettype = 'void'::regtype as silent from pg_proc where pronamespace = 'public'::regnamespace and proname = $1`, [name]);
  if (!action || !Object.keys(args).every((key) => /^p_\w+$/.test(key))) return json(404, { message: 'no such action' });
  try {
    const rows = await db.as(user, `select * from public.${name}(${Object.keys(args).map((key, i) => `${key} => $${i + 1}`).join(', ')})`, Object.values(args));
    if (action.silent) return { status: 204 };
    return json(200, action.list ? rows : Object.values(rows[0])[0]);
  } catch (error) {
    const { code, message } = error as { code?: string; message: string };
    return json(code === '42501' ? (user ? 403 : 401) : 400, { code, message });
  }
}

function file(path: string): Answer {
  const inside = path.replace(/^\/wisdom-reprinted(?=\/|$)/, '');
  if (inside === path) return { status: 302, to: '/wisdom-reprinted/' };
  const target = resolve(SITE, `.${inside}`);
  if (target !== SITE && !target.startsWith(SITE + sep)) return { status: 404 };
  try {
    if (statSync(target).isDirectory() && !path.endsWith('/')) return { status: 302, to: `${path}/` };
    const found = path.endsWith('/') ? resolve(target, 'index.html') : target;
    const type = TYPES[extname(found)] ?? 'application/octet-stream';
    const body = readFileSync(found);
    return { status: 200, type, body: extname(found) === '.html' ? body.toString().replace(/<body[^>]*>/, (tag) => tag + BANNER) : body };
  } catch {
    return { status: 404, type: TYPES['.html'], body: readFileSync(resolve(SITE, '404.html')) };
  }
}

createServer(async (request, response) => {
  let answer: Answer;
  try {
    const url = new URL(request.url!, HOME);
    const parts: Buffer[] = [];
    for await (const part of request) parts.push(part as Buffer);
    const body = parts.length ? JSON.parse(Buffer.concat(parts).toString()) : {};
    if (url.pathname.startsWith('/auth/v1/')) answer = await signIn(url, body);
    else if (url.pathname.startsWith('/rest/v1/rpc/')) {
      const user = request.headers.authorization?.replace('Bearer ', '') ?? null;
      answer = user && !(await exists(user)) ? json(401, { message: 'signed out' }) : await act(url.pathname.split('/').at(-1)!, body, user);
    } else answer = file(decodeURIComponent(url.pathname));
  } catch (error) {
    answer = json(500, { message: (error as Error).message });
  }
  response.writeHead(answer.status, { ...(answer.type && { 'Content-Type': answer.type }), ...(answer.to && { Location: answer.to }), 'Cache-Control': 'no-store' });
  response.end(answer.body);
}).listen(PORT, 'localhost', () => console.log(`Demo ready: ${HOME}/wisdom-reprinted/`));
