import { readdirSync, readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const MIGRATIONS = 'supabase/migrations';

/** What a Supabase project already has: its two roles, its accounts, and its generous default grants. */
const SUPABASE = `
  create role anon nologin;
  create role authenticated nologin;
  create schema auth;
  grant usage on schema auth, public to anon, authenticated;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant execute on functions to anon, authenticated;
`;

/** An empty database with its migrations applied, in order. Making one is slow, so it's made once and copied. */
async function prepare(before: string) {
  const db = new PGlite();
  await db.exec(SUPABASE);
  for (const file of readdirSync(MIGRATIONS).sort().filter((name) => name < before)) await db.exec(readFileSync(`${MIGRATIONS}/${file}`, 'utf8'));
  const copy = await db.dumpDataDir('none');
  await db.close();
  return copy;
}
const prepared = new Map<string, ReturnType<typeof prepare>>();

/** A fresh database of its own, with nobody in it yet. Give a number such as '0004' to stop before that migration. */
export async function openDatabase(before = '9999') {
  if (!prepared.has(before)) prepared.set(before, prepare(before));
  const db = new PGlite({ loadDataDir: await prepared.get(before)! });
  await db.waitReady;

  let people = 0;
  return {
    /** Run something as the database's owner. */
    admin: async <T = any>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows,
    /** Run one query as a signed-in person, or as a visitor when `user` is null. */
    as: <T = any>(user: string | null, sql: string, params: unknown[] = []) =>
      db.transaction(async (tx) => {
        await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [user ?? '']);
        await tx.exec(`set local role ${user ? 'authenticated' : 'anon'}`);
        return (await tx.query<T>(sql, params)).rows;
      }),
    /** Someone who has signed in with Google but not joined yet. */
    signUp: async (email = `reader${++people}@example.com`) =>
      (await db.query<{ id: string }>('insert into auth.users (email) values ($1) returning id', [email])).rows[0]!.id,
    /** Someone who has joined. */
    async member(name = `Reader ${people + 1}`) {
      const id = await this.signUp();
      await this.as(id, 'select join_site($1, true)', [name]);
      return id;
    },
    /** Apply one more migration, by its number. */
    migrate: async (number: string) => void (await db.exec(readFileSync(`${MIGRATIONS}/${readdirSync(MIGRATIONS).find((name) => name.startsWith(number))}`, 'utf8'))),
    close: () => db.close(),
  };
}
export type Database = Awaited<ReturnType<typeof openDatabase>>;
