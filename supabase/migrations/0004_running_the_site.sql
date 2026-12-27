-- Off switches, saved totals, discussions in parts, messages to the owner, and signs of trouble.
-- Run this once, after 0003. If any part fails, nothing is changed.
begin;

-- 1. Off switches ---------------------------------------------------------------------------------------------

create table private.settings (
  only_one boolean primary key default true check (only_one),
  comments boolean not null default true,
  votes boolean not null default true,
  joining boolean not null default true,
  hold boolean not null default false -- every comment waits for the owner, not only first ones
);
insert into private.settings default values;
alter table private.settings enable row level security;

create function public.set_switch(p_name text, p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.reviewer();
  if p_on is null then raise exception 'bad_request'; end if;
  case p_name
    when 'comments' then update private.settings set comments = p_on where only_one;
    when 'votes' then update private.settings set votes = p_on where only_one;
    when 'joining' then update private.settings set joining = p_on where only_one;
    when 'hold' then update private.settings set hold = p_on where only_one;
    else raise exception 'bad_request';
  end case;
end $$;

-- These watch the tables themselves, so no way of voting or joining can be forgotten. Taking a vote back still works.
create function private.votes_are_on() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not (select votes from private.settings) then raise exception 'votes_paused'; end if;
  return null;
end $$;
create trigger votes_are_on before insert or update on private.sides for each statement execute function private.votes_are_on();
create trigger votes_are_on before insert or update on private.votes for each statement execute function private.votes_are_on();
create trigger votes_are_on before insert on private.likes for each statement execute function private.votes_are_on();

create function private.joining_is_on() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not (select joining from private.settings) then raise exception 'joining_paused'; end if;
  return null;
end $$;
create trigger joining_is_on before insert on private.members for each statement execute function private.joining_is_on();

-- 2. Saved totals ---------------------------------------------------------------------------------------------
-- Counting every vote again for every visitor gets slow in a crowd. Each change now updates a saved total,
-- and visitors only read it.

create table private.totals (
  story text primary key,
  side1 int not null default 0,
  side2 int not null default 0,
  "both" int not null default 0,
  comments int not null default 0,
  top_id bigint,
  top_name text,
  top_body text,
  top_likes int
);
create table private.quote_totals (
  story text not null,
  quote text not null,
  fits int not null,
  total int not null,
  primary key (story, quote)
);
alter table private.totals enable row level security;
alter table private.quote_totals enable row level security;

-- "root" is the comment that starts the thread this one is in.
alter table private.comments add column root bigint, add column likes int not null default 0, add column minds int not null default 0;
with recursive line as (
  select id, id as root from private.comments where parent is null
  union all
  select c.id, line.root from private.comments c join line on c.parent = line.id
)
update private.comments c set root = line.root, likes = private.like_count(c.id), minds = private.mind_count(c.id) from line where line.id = c.id;
alter table private.comments alter column root set not null;
create index comments_by_root on private.comments (root);
drop index private.comments_by_place;
create index comments_by_story on private.comments (story);

create function private.find_root() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.root := coalesce((select root from private.comments where id = new.parent), new.id);
  return new;
end $$;
create trigger find_root before insert on private.comments for each row execute function private.find_root();

-- Changes to one story's totals take turns. The count comes after the wait, so it always includes the change before it.
create function private.wait_for(p_story text) returns void
language sql set search_path = '' as $$
  select pg_advisory_xact_lock(hashtextextended('totals:' || p_story, 0))
$$;

create function private.count_sides(p_story text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.wait_for(p_story);
  insert into private.totals (story, side1, side2, "both")
    select p_story, count(*) filter (where s.side = 1), count(*) filter (where s.side = 2), count(*) filter (where s.side = 3)
    from private.sides s join private.members m using (user_id) where s.story = p_story and not m.blocked
  on conflict (story) do update set side1 = excluded.side1, side2 = excluded.side2, "both" = excluded."both";
end $$;

create function private.count_votes(p_story text, p_quote text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.wait_for(p_story);
  insert into private.quote_totals (story, quote, fits, total)
    select p_story, p_quote, count(*) filter (where v.fits), count(*)
    from private.votes v join private.members m using (user_id) where v.story = p_story and v.quote = p_quote and not m.blocked
  on conflict (story, quote) do update set fits = excluded.fits, total = excluded.total;
end $$;

-- How many comments show, and the one readers like best once three of them do.
create function private.count_talk(p_story text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  shown int;
  best record;
begin
  perform private.wait_for(p_story);
  select count(*) into shown from private.comments c where c.story = p_story and c.status = 'shown';
  select c.id, m.name, left(c.body, 400) as body, c.likes into best
    from private.comments c join private.members m on m.user_id = c.user_id
    where c.story = p_story and c.status = 'shown' and c.likes >= 3
    order by c.likes desc, c.id limit 1;
  insert into private.totals (story, comments, top_id, top_name, top_body, top_likes)
    values (p_story, shown, best.id, best.name, best.body, best.likes)
  on conflict (story) do update set comments = excluded.comments, top_id = excluded.top_id, top_name = excluded.top_name,
    top_body = excluded.top_body, top_likes = excluded.top_likes;
end $$;

-- Likes and changed minds. Saving them changes the comment, which counts the story's talk again.
create function private.count_favor(p_comments bigint[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform from private.comments where id = any (p_comments) order by id for update;
  update private.comments c set likes = now_is.likes, minds = now_is.minds
    from (select id, private.like_count(id) as likes, private.mind_count(id) as minds from private.comments where id = any (p_comments)) now_is
    where c.id = now_is.id and (c.likes, c.minds) is distinct from (now_is.likes, now_is.minds);
end $$;

create function private.recount() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  spot record;
begin
  if tg_table_name = 'sides' then
    for spot in select distinct story from changed order by story loop perform private.count_sides(spot.story); end loop;
  elsif tg_table_name = 'votes' then
    for spot in select distinct story, quote from changed order by story, quote loop perform private.count_votes(spot.story, spot.quote); end loop;
  elsif tg_table_name = 'comments' then
    for spot in select distinct story from changed order by story loop perform private.count_talk(spot.story); end loop;
  else
    perform private.count_favor(array(select distinct comment_id from changed));
  end if;
  return null;
end $$;

create trigger recount_new after insert on private.sides referencing new table as changed for each statement execute function private.recount();
create trigger recount_changed after update on private.sides referencing new table as changed for each statement execute function private.recount();
create trigger recount_gone after delete on private.sides referencing old table as changed for each statement execute function private.recount();
create trigger recount_new after insert on private.votes referencing new table as changed for each statement execute function private.recount();
create trigger recount_changed after update on private.votes referencing new table as changed for each statement execute function private.recount();
create trigger recount_gone after delete on private.votes referencing old table as changed for each statement execute function private.recount();
create trigger recount_new after insert on private.comments referencing new table as changed for each statement execute function private.recount();
create trigger recount_changed after update on private.comments referencing new table as changed for each statement execute function private.recount();
create trigger recount_new after insert on private.likes referencing new table as changed for each statement execute function private.recount();
create trigger recount_gone after delete on private.likes referencing old table as changed for each statement execute function private.recount();
create trigger recount_new after insert on private.credits referencing new table as changed for each statement execute function private.recount();
create trigger recount_changed after update on private.credits referencing new table as changed for each statement execute function private.recount();
create trigger recount_before after update on private.credits referencing old table as changed for each statement execute function private.recount();
create trigger recount_gone after delete on private.credits referencing old table as changed for each statement execute function private.recount();

-- A blocked member's votes and likes stop counting, and count again if they are let back in.
create function private.recount_member() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  spot record;
begin
  for spot in select story from private.sides where user_id = new.user_id order by story loop perform private.count_sides(spot.story); end loop;
  for spot in select story, quote from private.votes where user_id = new.user_id order by story, quote loop perform private.count_votes(spot.story, spot.quote); end loop;
  perform private.count_favor(array(
    select comment_id from private.likes where user_id = new.user_id union select comment_id from private.credits where user_id = new.user_id));
  return null;
end $$;
create trigger recount_member after update of blocked on private.members for each row
  when (old.blocked is distinct from new.blocked) execute function private.recount_member();

-- Count what is already here.
do $$
declare
  spot record;
begin
  for spot in select distinct story from private.sides loop perform private.count_sides(spot.story); end loop;
  for spot in select distinct story, quote from private.votes loop perform private.count_votes(spot.story, spot.quote); end loop;
  for spot in select distinct story from private.comments loop perform private.count_talk(spot.story); end loop;
end $$;

create or replace function public.story_pulse(p_story text default null)
returns table (story text, side1 int, side2 int, "both" int, comments int, top_id bigint, top_name text, top_body text, top_likes int)
language sql stable security definer set search_path = '' as $$
  select t.story, t.side1, t.side2, t."both", t.comments, t.top_id, t.top_name, t.top_body, t.top_likes
  from private.totals t
  where (p_story is null or t.story = p_story) and t.side1 + t.side2 + t."both" + t.comments > 0
  order by t.side1 + t.side2 + t."both" + t.comments desc
$$;

create or replace function public.quote_scores(p_story text default null)
returns table (story text, quote text, fits int, total int)
language sql stable security definer set search_path = '' as $$
  select q.story, q.quote, q.fits, q.total from private.quote_totals q
  where q.total > 0 and (p_story is null or q.story = p_story)
$$;

-- 3. Discussions in parts -------------------------------------------------------------------------------------

-- Ten threads at a time, best or newest first, with up to 60 replies in each. With p_around, only the thread that
-- holds that comment, in full. "threads" says how many there are, and "below" how many comments are under the first one in this thread.
drop function public.story_thread(text);
create function public.story_thread(p_story text, p_order text default 'top', p_skip int default 0, p_around bigint default null)
returns table (id bigint, parent bigint, depth int, quote text, name text, body text, posted timestamptz, status text,
  mine boolean, likes int, liked boolean, minds int, credited boolean, threads int, below int)
language sql stable security definer set search_path = '' as $$
  with recursive here as (
    select c.id, c.root, c.likes + 3 * c.minds as pull,
      coalesce(c.status = 'shown' or (c.user_id = (select auth.uid()) and c.status in ('waiting', 'reported')), false) as open
    from private.comments c where c.story = p_story
  ), talks as (
    select h.root, (count(*) over ())::int as threads, (count(*) filter (where h.open and h.id <> h.root))::int as replies,
      coalesce(sum(h.pull) filter (where h.open and h.id = h.root), 0) as pull
    from here h group by h.root having bool_or(h.open)
  ), page as (
    select t.* from talks t
    where p_around is null or t.root = (select c.root from private.comments c where c.id = p_around)
    order by case when p_order = 'new' then 0 else t.pull + t.replies end desc, t.root desc
    limit 10 offset case when p_around is null then greatest(p_skip, 0) else 0 end
  ), near as (
    select c.id, c.parent, c.root, coalesce(c.status = 'shown' or (c.user_id = (select auth.uid()) and c.status in ('waiting', 'reported')), false) as open
    from private.comments c join page p on p.root = c.root
  ), kept as (
    -- A comment that is gone or hidden keeps an empty place while something under it can still be read.
    select n.id, n.parent, n.root, n.open from near n where n.open
    union
    select n.id, n.parent, n.root, n.open from near n join kept k on n.id = k.parent
  ), placed as (
    -- A reply is always newer than what it answers, so the oldest ones never leave a reply without its place.
    select k.*, row_number() over (partition by k.root order by k.id) as place from kept k
  )
  select c.id, c.parent, c.depth::int, c.quote,
    case when p.open then m.name end,
    case when p.open then c.body end,
    c.posted,
    case c.status when 'reported' then 'hidden' else c.status end,
    p.open and c.user_id is not distinct from (select auth.uid()),
    case when p.open then c.likes else 0 end,
    exists (select from private.likes l where l.comment_id = c.id and l.user_id = (select auth.uid())),
    case when p.open then c.minds else 0 end,
    exists (select from private.credits r where r.comment_id = c.id and r.user_id = (select auth.uid())),
    g.threads, g.replies
  from placed p join page g on g.root = p.root join private.comments c on c.id = p.id left join private.members m on m.user_id = c.user_id
  where p.place <= case when p_around is null then 61 else 900 end
  order by c.id
$$;

-- How many comments are about each quote.
create function public.quote_talk(p_story text) returns table (quote text, total int)
language sql stable security definer set search_path = '' as $$
  select c.quote, count(*)::int from private.comments c
  where c.story = p_story and c.status = 'shown' and c.quote is not null group by c.quote
$$;

-- As before, with the switches.
create or replace function public.add_comment(p_story text, p_quote text, p_parent bigint, p_body text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.member();
  words text := regexp_replace(btrim(replace(p_body, E'\r', ''), E' \t\n'), '\n{3,}', E'\n\n', 'g');
  above private.comments;
  outcome text;
begin
  perform private.take_turns(me);
  if exists (select from private.settings s, private.members m where not s.comments and m.user_id = me and not m.can_review) then
    raise exception 'comments_paused';
  end if;
  if not private.is_id(p_story) or not (p_quote is null or private.is_id(p_quote))
    or words is null or char_length(words) not between 1 and 1000 then
    raise exception 'bad_request';
  end if;
  if p_parent is not null then
    select * into above from private.comments c where c.id = p_parent and c.story = p_story and c.status = 'shown' and c.depth < 4;
    if above.id is null then raise exception 'bad_request'; end if;
  end if;
  if (select count(*) from private.comments c where c.user_id = me and c.posted > now() - interval '1 hour') >= 10
    or (select count(*) from private.comments c where c.user_id = me and c.status = 'waiting') >= 3 then
    raise exception 'too_many';
  end if;
  select case when m.can_review or (m.approved and not s.hold) then 'shown' else 'waiting' end into outcome
    from private.members m, private.settings s where m.user_id = me;
  insert into private.comments (story, quote, parent, depth, user_id, body, status)
    values (p_story, case when p_parent is null then p_quote else above.quote end, p_parent, coalesce(above.depth + 1, 0), me, words, outcome);
  return outcome;
end $$;

-- 4. Messages to the owner ------------------------------------------------------------------------------------

create table private.messages (
  id bigint generated always as identity primary key,
  body text not null,
  reply_to text, -- only if the sender gave one
  sent timestamptz not null default now()
);
alter table private.messages enable row level security;

-- Nobody has to sign in, so the inbox itself has limits.
create function public.send_message(p_body text, p_reply_to text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  words text := btrim(p_body, E' \t\r\n');
  reply text := nullif(btrim(p_reply_to), '');
begin
  perform pg_advisory_xact_lock(hashtextextended('messages', 0));
  if words is null or char_length(words) not between 1 and 2000 then raise exception 'bad_request'; end if;
  if reply is not null and (char_length(reply) > 254 or reply !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') then raise exception 'bad_email'; end if;
  if (select count(*) from private.messages) >= 200
    or (select count(*) from private.messages m where m.sent > now() - interval '1 hour') >= 30 then
    raise exception 'inbox_full';
  end if;
  insert into private.messages (body, reply_to) values (words, reply);
end $$;

create function public.read_messages() returns table (id bigint, body text, reply_to text, sent timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.reviewer();
  return query select m.id, m.body, m.reply_to, m.sent from private.messages m order by m.id limit 50;
end $$;

create function public.clear_message(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.reviewer();
  delete from private.messages where id = p_id;
end $$;

-- 5. The control panel ----------------------------------------------------------------------------------------

create function public.overview() returns table (comments boolean, votes boolean, joining boolean, hold boolean,
  waiting int, reported int, messages int, members int, new_members int, new_comments int, space int)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.reviewer();
  return query select s.comments, s.votes, s.joining, s.hold,
    (select count(*)::int from private.comments c where c.status = 'waiting'),
    (select count(*)::int from private.comments c where c.status = 'reported'),
    (select count(*)::int from private.messages),
    (select count(*)::int from private.members),
    (select count(*)::int from private.members m where m.joined_at > now() - interval '1 day'),
    (select count(*)::int from private.comments c where c.posted > now() - interval '1 day' and c.status <> 'removed'),
    (pg_database_size(current_database()) / 1024 / 1024)::int -- in MB
  from private.settings s;
end $$;

-- Reports first, then new members, then what a block has hidden. Fifty at a time.
create or replace function public.review_queue()
returns table (id bigint, story text, quote text, name text, body text, posted timestamptz, reason text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.reviewer();
  return query
    select c.id, c.story, c.quote, m.name, c.body, c.posted, r.reason
    from private.comments c join private.members m on m.user_id = c.user_id
    cross join lateral (select case when c.status = 'waiting' then 'new' when m.blocked then 'blocked' else 'reported' end as reason) r
    where c.status in ('waiting', 'reported')
    order by array_position(array['reported', 'new', 'blocked'], r.reason), c.posted, c.id
    limit 50;
end $$;

-- Approve or remove many at once. Returns how many were still waiting for a decision.
create function public.review_comments(p_ids bigint[], p_decision text) returns int
language plpgsql security definer set search_path = '' as $$
declare
  each bigint;
  done int := 0;
begin
  perform private.reviewer();
  if p_decision is null or p_decision not in ('approve', 'remove') then raise exception 'bad_request'; end if;
  for each in select c.id from private.comments c where c.id = any (p_ids) and c.status in ('waiting', 'reported') order by c.id for update loop
    perform public.review_comment(each, p_decision);
    done := done + 1;
  end loop;
  return done;
end $$;

-- 6. Signs of trouble -----------------------------------------------------------------------------------------

-- What needs the owner, in a word each. Anyone may ask, because the hourly check does so without a password.
-- It never says how many, who or where.
create function public.site_needs() returns setof text
language sql stable security definer set search_path = '' as $$
  select 'reports' where (select count(*) from private.comments c join private.members m using (user_id) where c.status = 'reported' and not m.blocked) >= 5
  union all
  select 'comment_rush' where (select count(*) from private.comments where posted > now() - interval '1 hour') >= 60
  union all
  select 'account_rush' where (select count(*) from private.members where joined_at > now() - interval '1 hour') >= 100
  union all
  select 'nearly_full' where pg_database_size(current_database()) > 400::bigint * 1024 * 1024
  union all
  select 'waiting' where exists (
    select from private.comments c join private.members m using (user_id)
    where c.status in ('waiting', 'reported') and not m.blocked and c.posted < now() - interval '1 day'
  ) or exists (select from private.messages where sent < now() - interval '1 day')
  union all
  select 'switched_off' from private.settings where hold or not (comments and votes and joining)
$$;

revoke execute on all functions in schema private from public;
revoke execute on function
  public.set_switch(text, boolean), public.story_thread(text, text, int, bigint), public.quote_talk(text),
  public.send_message(text, text), public.read_messages(), public.clear_message(bigint), public.overview(),
  public.review_comments(bigint[], text), public.site_needs()
from public, anon, authenticated;
grant execute on function
  public.story_thread(text, text, int, bigint), public.quote_talk(text), public.send_message(text, text), public.site_needs()
to anon, authenticated;
grant execute on function
  public.set_switch(text, boolean), public.read_messages(), public.clear_message(bigint), public.overview(), public.review_comments(bigint[], text)
to authenticated;

commit;
