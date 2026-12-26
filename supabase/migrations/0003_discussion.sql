-- Sides, likes, changed minds, and one thread for each story.
-- Run this once, after 0002. If any part fails, nothing is changed.
begin;

-- Where a member stands on a story: 1 and 2 are its two sides, 3 is "both have a point".
create table private.sides (
  user_id uuid not null references private.members on delete cascade,
  story text not null,
  side smallint not null check (side between 1 and 3),
  primary key (user_id, story)
);
create index sides_by_story on private.sides (story);

create table private.likes (
  comment_id bigint not null references private.comments on delete cascade,
  user_id uuid not null references private.members on delete cascade,
  primary key (comment_id, user_id)
);
create index likes_by_member on private.likes (user_id);

-- The comment that changed a member's mind about a story. One for each story.
create table private.credits (
  user_id uuid not null references private.members on delete cascade,
  story text not null,
  comment_id bigint not null references private.comments on delete cascade,
  primary key (user_id, story)
);
create index credits_by_comment on private.credits (comment_id);

alter table private.sides enable row level security;
alter table private.likes enable row level security;
alter table private.credits enable row level security;

alter table private.comments add column depth smallint not null default 0 check (depth between 0 and 4);
update private.comments set depth = 1 where parent is not null;

create function private.like_count(p_comment bigint) returns int
language sql stable set search_path = '' as $$
  select count(*)::int from private.likes l join private.members m using (user_id) where l.comment_id = p_comment and not m.blocked
$$;

create function private.mind_count(p_comment bigint) returns int
language sql stable set search_path = '' as $$
  select count(*)::int from private.credits c join private.members m using (user_id) where c.comment_id = p_comment and not m.blocked
$$;

-- What readers are doing on each story: the sides they take, how much they are talking,
-- and the comment they like best once three of them like it. The busiest stories come first.
create function public.story_pulse(p_story text default null)
returns table (story text, side1 int, side2 int, "both" int, comments int, top_id bigint, top_name text, top_body text, top_likes int)
language sql stable security definer set search_path = '' as $$
  with picked as (
    select s.story, (count(*) filter (where s.side = 1))::int as side1, (count(*) filter (where s.side = 2))::int as side2,
      (count(*) filter (where s.side = 3))::int as neither
    from private.sides s join private.members m using (user_id)
    where not m.blocked and (p_story is null or s.story = p_story)
    group by s.story
  ), talk as (
    select c.story, count(*)::int as comments
    from private.comments c where c.status = 'shown' and (p_story is null or c.story = p_story)
    group by c.story
  ), best as (
    select distinct on (c.story) c.story, c.id, m.name, left(c.body, 400) as body, n.likes
    from private.comments c join private.members m on m.user_id = c.user_id
    cross join lateral (select private.like_count(c.id) as likes) n
    where c.status = 'shown' and n.likes >= 3 and (p_story is null or c.story = p_story)
    order by c.story, n.likes desc, c.id
  )
  select story, coalesce(picked.side1, 0), coalesce(picked.side2, 0), coalesce(picked.neither, 0), coalesce(talk.comments, 0),
    best.id, best.name, best.body, best.likes
  from picked full join talk using (story) left join best using (story)
  order by coalesce(picked.side1 + picked.side2 + picked.neither, 0) + coalesce(talk.comments, 0) desc
$$;

create function public.my_sides() returns table (story text, side int)
language sql stable security definer set search_path = '' as $$
  select s.story, s.side::int from private.sides s where s.user_id = auth.uid()
$$;

-- 1, 2 or 3, or null to take it back. Returns the new totals.
create function public.pick_side(p_story text, p_side int) returns table (side1 int, side2 int, "both" int)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  me uuid := private.member();
begin
  if not private.is_id(p_story) or p_side not between 1 and 3 then raise exception 'bad_request'; end if;
  if p_side is null then
    delete from private.sides where user_id = me and story = p_story;
  else
    if (select count(*) from private.sides where user_id = me and story <> p_story) >= 500 then raise exception 'too_many'; end if;
    insert into private.sides values (me, p_story, p_side)
    on conflict (user_id, story) do update set side = excluded.side;
  end if;
  return query
    select coalesce(max(p.side1), 0), coalesce(max(p.side2), 0), coalesce(max(p."both"), 0) from public.story_pulse(p_story) p;
end $$;

-- Everything a reader may see in a story's thread. A comment that is gone or hidden keeps an empty place
-- while something under it can still be read.
create function public.story_thread(p_story text)
returns table (id bigint, parent bigint, depth int, quote text, name text, body text, posted timestamptz, status text,
  mine boolean, likes int, liked boolean, minds int, credited boolean)
language sql stable security definer set search_path = '' as $$
  with recursive here as (
    select c.*, c.status = 'shown' or (c.user_id = auth.uid() and c.status in ('waiting', 'reported')) as open
    from private.comments c where c.story = p_story
  ), kept as (
    select h.id, h.parent from here h where h.open
    union
    select h.id, h.parent from here h join kept k on h.id = k.parent
  )
  select h.id, h.parent, h.depth::int, h.quote,
    case when h.open then m.name end,
    case when h.open then h.body end,
    h.posted,
    case h.status when 'reported' then 'hidden' else h.status end,
    coalesce(h.open and h.user_id = auth.uid(), false),
    case when h.open then private.like_count(h.id) else 0 end,
    exists (select from private.likes l where l.comment_id = h.id and l.user_id = auth.uid()),
    case when h.open then private.mind_count(h.id) else 0 end,
    exists (select from private.credits c where c.comment_id = h.id and c.user_id = auth.uid())
  from here h join kept using (id) left join private.members m on m.user_id = h.user_id
  order by h.id
$$;

-- Comments are about the story. One may name a quote, and its replies stay with that quote.
create or replace function public.add_comment(p_story text, p_quote text, p_parent bigint, p_body text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.member();
  words text := regexp_replace(btrim(replace(p_body, E'\r', ''), E' \t\n'), '\n{3,}', E'\n\n', 'g');
  above private.comments;
  outcome text;
begin
  perform private.take_turns(me);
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
  select case when m.approved or m.can_review then 'shown' else 'waiting' end into outcome
    from private.members m where m.user_id = me;
  insert into private.comments (story, quote, parent, depth, user_id, body, status)
    values (p_story, case when p_parent is null then p_quote else above.quote end, p_parent, coalesce(above.depth + 1, 0), me, words, outcome);
  return outcome;
end $$;

-- Somebody else's comment that everyone can see, or an error.
create function private.likeable(p_id bigint, p_me uuid) returns private.comments
language plpgsql stable set search_path = '' as $$
declare
  found_one private.comments;
begin
  select * into found_one from private.comments c where c.id = p_id and c.status = 'shown' and c.user_id is distinct from p_me;
  if found_one.id is null then raise exception 'bad_request'; end if;
  return found_one;
end $$;

-- Returns how many people like the comment now.
create function public.like_comment(p_id bigint, p_like boolean) returns int
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.member();
begin
  perform private.likeable(p_id, me);
  if p_like then
    insert into private.likes values (p_id, me) on conflict do nothing;
  else
    delete from private.likes where comment_id = p_id and user_id = me;
  end if;
  return private.like_count(p_id);
end $$;

-- "This changed my mind": moves the member to another side of the story, and credits the comment that did it.
create function public.credit_comment(p_id bigint, p_side int) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.member();
  told private.comments := private.likeable(p_id, me);
begin
  if p_side is null or p_side not between 1 and 3 then raise exception 'bad_request'; end if;
  update private.sides s set side = p_side where s.user_id = me and s.story = told.story and s.side <> p_side;
  if not found then raise exception 'bad_request'; end if;
  insert into private.credits values (me, told.story, p_id)
  on conflict (user_id, story) do update set comment_id = excluded.comment_id;
end $$;

-- What a member's own comments have done.
create function public.my_record() returns table (comments int, likes int, minds int)
language sql stable security definer set search_path = '' as $$
  select count(*)::int, coalesce(sum(private.like_count(c.id)), 0)::int, coalesce(sum(private.mind_count(c.id)), 0)::int
  from private.comments c where c.user_id = auth.uid() and c.status = 'shown'
$$;

create function public.my_replies() returns table (id bigint, story text, name text, body text, posted timestamptz)
language sql stable security definer set search_path = '' as $$
  select r.id, r.story, m.name, left(r.body, 200), r.posted
  from private.comments c join private.comments r on r.parent = c.id join private.members m on m.user_id = r.user_id
  where c.user_id = auth.uid() and r.user_id <> auth.uid() and r.status = 'shown'
  order by r.id desc limit 10
$$;

-- One thread for each story replaces the separate lists under every quote.
drop function public.list_comments(text, text);
drop function public.comment_counts(text);

revoke execute on all functions in schema private from public;
revoke execute on function
  public.story_pulse(text), public.story_thread(text), public.my_sides(), public.pick_side(text, int),
  public.like_comment(bigint, boolean), public.credit_comment(bigint, int), public.my_record(), public.my_replies()
from public, anon, authenticated;
grant execute on function public.story_pulse(text), public.story_thread(text) to anon, authenticated;
grant execute on function
  public.my_sides(), public.pick_side(text, int), public.like_comment(bigint, boolean), public.credit_comment(bigint, int),
  public.my_record(), public.my_replies()
to authenticated;

commit;
