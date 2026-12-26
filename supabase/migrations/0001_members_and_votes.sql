-- Members and votes.
-- The tables sit in a private schema that no browser can reach. The site may only call the functions in
-- "public" below. Each one checks who is asking, and says exactly who may call it.

create schema private;
revoke all on schema private from public;

create table private.members (
  user_id uuid primary key references auth.users on delete cascade,
  name text not null,
  approved boolean not null default false,
  blocked boolean not null default false,
  can_review boolean not null default false,
  joined_at timestamptz not null default now()
);
create unique index members_name on private.members (lower(name));

-- Names nobody can take, so a comment never looks like it comes from someone quoted here.
create table private.reserved_names (name text primary key check (name = lower(name)));
insert into private.reserved_names values
  ('wisdom reprinted'), ('admin'), ('editor'), ('moderator'),
  ('benjamin franklin'), ('george washington'), ('john adams'), ('thomas jefferson'), ('james madison'),
  ('alexander hamilton'), ('abraham lincoln'), ('ulysses s grant'), ('ulysses grant'), ('theodore roosevelt'),
  ('teddy roosevelt'), ('franklin d roosevelt'), ('franklin roosevelt'), ('dwight d eisenhower'),
  ('dwight eisenhower'), ('john f kennedy'), ('john kennedy');

-- One-way fingerprints of blocked people's emails, so deleting an account is not a way back in.
create table private.blocked_people (fingerprint bytea primary key);

create table private.votes (
  user_id uuid not null references private.members on delete cascade,
  story text not null,
  quote text not null,
  fits boolean not null,
  primary key (user_id, story, quote)
);
create index votes_by_quote on private.votes (story, quote);

alter table private.members enable row level security;
alter table private.reserved_names enable row level security;
alter table private.blocked_people enable row level security;
alter table private.votes enable row level security;

create function private.fingerprint(p_user uuid) returns bytea
language sql stable set search_path = '' as $$
  select sha256(convert_to(lower(email), 'UTF8')) from auth.users where id = p_user
$$;

-- The member who is asking, or an error that says why there isn't one.
create function private.member() returns uuid
language plpgsql stable set search_path = '' as $$
declare
  is_blocked boolean;
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  select blocked into is_blocked from private.members where user_id = auth.uid();
  if not found then raise exception 'not_member'; end if;
  if is_blocked then raise exception 'blocked'; end if;
  return auth.uid();
end $$;

-- Story and quote ids are file names, such as "who-decides-war".
create function private.is_id(p_id text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(p_id ~ '^[a-z0-9-]{1,100}$', false)
$$;

create function public.join_site(p_name text, p_is_13 boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  chosen text := btrim(p_name);
begin
  if not exists (select from auth.users where id = auth.uid()) then raise exception 'not_signed_in'; end if;
  if exists (select from private.members where user_id = auth.uid()) then raise exception 'bad_request'; end if;
  if exists (select from private.blocked_people where fingerprint = private.fingerprint(auth.uid())) then
    raise exception 'blocked';
  end if;
  if p_is_13 is not true then raise exception 'too_young'; end if;
  if chosen is null or length(chosen) not between 3 and 24
    or chosen !~ '^[A-Za-z0-9À-ÖØ-öø-ÿ]+( [A-Za-z0-9À-ÖØ-öø-ÿ]+)*$' then
    raise exception 'bad_name';
  end if;
  if exists (select from private.reserved_names where name = lower(chosen)) then raise exception 'name_taken'; end if;
  insert into private.members (user_id, name) values (auth.uid(), chosen);
exception when unique_violation then
  raise exception 'name_taken';
end $$;

-- No row until the person has joined.
create function public.my_account() returns table (name text, can_review boolean, blocked boolean)
language sql stable security definer set search_path = '' as $$
  select m.name, m.can_review, m.blocked from private.members m where m.user_id = auth.uid()
$$;

create function public.quote_scores(p_story text default null)
returns table (story text, quote text, fits int, total int)
language sql stable security definer set search_path = '' as $$
  select v.story, v.quote, (count(*) filter (where v.fits))::int, count(*)::int
  from private.votes v join private.members m using (user_id)
  where not m.blocked and (p_story is null or v.story = p_story)
  group by v.story, v.quote
$$;

create function public.my_votes(p_story text) returns table (quote text, fits boolean)
language sql stable security definer set search_path = '' as $$
  select v.quote, v.fits from private.votes v where v.user_id = auth.uid() and v.story = p_story
$$;

-- true for "Fits", false for "Doesn't fit", null to take the vote back. Returns the new score.
create function public.cast_vote(p_story text, p_quote text, p_fits boolean) returns table (fits int, total int)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  me uuid := private.member();
begin
  if not (private.is_id(p_story) and private.is_id(p_quote)) then raise exception 'bad_request'; end if;
  if p_fits is null then
    delete from private.votes where user_id = me and story = p_story and quote = p_quote;
  else
    if (select count(*) from private.votes where user_id = me and not (story = p_story and quote = p_quote)) >= 500 then
      raise exception 'too_many';
    end if;
    insert into private.votes values (me, p_story, p_quote, p_fits)
    on conflict (user_id, story, quote) do update set fits = excluded.fits;
  end if;
  return query
    select coalesce(max(s.fits), 0), coalesce(max(s.total), 0)
    from public.quote_scores(p_story) s where s.quote = p_quote;
end $$;

-- Also works for someone who signed in but never joined.
create function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  insert into private.blocked_people
    select private.fingerprint(user_id) from private.members
    where user_id = auth.uid() and blocked and private.fingerprint(user_id) is not null
    on conflict do nothing;
  delete from auth.users where id = auth.uid();
end $$;

-- Supabase lets everyone call new functions unless told otherwise, so start from nobody.
revoke execute on all functions in schema private from public;
revoke execute on function
  public.quote_scores(text), public.join_site(text, boolean), public.my_account(), public.my_votes(text),
  public.cast_vote(text, text, boolean), public.delete_my_account()
from public, anon, authenticated;
grant execute on function public.quote_scores(text) to anon, authenticated;
grant execute on function
  public.join_site(text, boolean), public.my_account(), public.my_votes(text),
  public.cast_vote(text, text, boolean), public.delete_my_account()
to authenticated;
