-- Comments, reports and the owner's review list.
-- Run this once, after 0001. If any part fails, nothing is changed.
begin;

create table private.comments (
  id bigint generated always as identity primary key,
  story text not null,
  quote text, -- empty when the comment is about the story itself
  parent bigint references private.comments on delete cascade,
  user_id uuid references private.members on delete set null,
  body text not null,
  status text not null check (status in ('waiting', 'shown', 'reported', 'removed')),
  cleared boolean not null default false, -- the owner has looked at it and approved it
  posted timestamptz not null default now()
);
create index comments_by_place on private.comments (story, quote);
create index comments_by_parent on private.comments (parent);
create index comments_by_member on private.comments (user_id, posted);
create index comments_to_review on private.comments (posted) where status in ('waiting', 'reported');

create table private.reports (
  comment_id bigint not null references private.comments on delete cascade,
  user_id uuid not null references private.members on delete cascade,
  primary key (comment_id, user_id)
);
create index reports_by_member on private.reports (user_id);

-- One line per report for the last day, by fingerprint instead of account, so deleting an account
-- and joining again doesn't allow more reports.
create table private.report_log (
  fingerprint bytea not null,
  reported_at timestamptz not null default now()
);
create index report_log_by_person on private.report_log (fingerprint);

alter table private.comments enable row level security;
alter table private.reports enable row level security;
alter table private.report_log enable row level security;

-- When a member goes, however that happens, so does everything they wrote.
create function private.blank_comments() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update private.comments set status = 'removed', body = '' where user_id = old.user_id;
  return old;
end $$;
create trigger blank_comments before delete on private.members
  for each row execute function private.blank_comments();

create function private.reviewer() returns uuid
language plpgsql stable set search_path = '' as $$
declare
  me uuid := private.member();
begin
  if not (select can_review from private.members where user_id = me) then raise exception 'not_reviewer'; end if;
  return me;
end $$;

-- Make one member's requests take turns, so sending many at once can't slip past a limit.
create function private.take_turns(p_user uuid) returns void
language sql set search_path = '' as $$
  select pg_advisory_xact_lock(hashtextextended(p_user::text, 0))
$$;

-- What each reader may see. A comment that is gone or hidden keeps an empty place while it has replies.
create function public.list_comments(p_story text, p_quote text default null)
returns table (id bigint, parent bigint, name text, body text, posted timestamptz, status text, mine boolean)
language sql stable security definer set search_path = '' as $$
  select c.id, c.parent,
    case when seen.readable then m.name end,
    case when seen.readable then c.body end,
    c.posted,
    case c.status when 'reported' then 'hidden' else c.status end,
    seen.readable and who.me
  from private.comments c
  left join private.members m on m.user_id = c.user_id
  cross join lateral (select coalesce(c.user_id = auth.uid(), false) as me) who
  cross join lateral (select c.status = 'shown' or (who.me and c.status in ('waiting', 'reported')) as readable) seen
  where c.story = p_story and c.quote is not distinct from p_quote
    and (seen.readable or (c.status in ('removed', 'reported') and exists (
      select from private.comments r
      where r.parent = c.id and (r.status = 'shown' or (r.user_id = auth.uid() and r.status in ('waiting', 'reported')))
    )))
  order by coalesce(c.parent, c.id), c.id
$$;

create function public.comment_counts(p_story text) returns table (quote text, total int)
language sql stable security definer set search_path = '' as $$
  select c.quote, count(*)::int from private.comments c where c.story = p_story and c.status = 'shown' group by c.quote
$$;

-- Returns 'shown', or 'waiting' until the owner has approved this member's first comment.
create function public.add_comment(p_story text, p_quote text, p_parent bigint, p_body text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.member();
  words text := regexp_replace(btrim(replace(p_body, E'\r', ''), E' \t\n'), '\n{3,}', E'\n\n', 'g');
  outcome text;
begin
  perform private.take_turns(me);
  if not private.is_id(p_story) or not (p_quote is null or private.is_id(p_quote))
    or words is null or char_length(words) not between 1 and 1000 then
    raise exception 'bad_request';
  end if;
  if p_parent is not null and not exists (
    select from private.comments c
    where c.id = p_parent and c.parent is null and c.status = 'shown'
      and c.story = p_story and c.quote is not distinct from p_quote
  ) then
    raise exception 'bad_request';
  end if;
  if (select count(*) from private.comments c where c.user_id = me and c.posted > now() - interval '1 hour') >= 10
    or (select count(*) from private.comments c where c.user_id = me and c.status = 'waiting') >= 3 then
    raise exception 'too_many';
  end if;
  select case when m.approved or m.can_review then 'shown' else 'waiting' end into outcome
    from private.members m where m.user_id = me;
  insert into private.comments (story, quote, parent, user_id, body, status)
    values (p_story, p_quote, p_parent, me, words, outcome);
  return outcome;
end $$;

create function public.remove_my_comment(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.member();
  was text;
begin
  select status into was from private.comments where id = p_id and user_id = me and status <> 'removed' for update;
  if was is null then raise exception 'bad_request'; end if;
  update private.comments set status = 'removed', body = '' where id = p_id;
  -- Deleting a reported comment keeps the owner from seeing it, so the next one has to wait for review.
  if was = 'reported' then update private.members set approved = false where user_id = me; end if;
end $$;

-- Returns 'hidden', or 'kept' when the owner has already cleared the comment.
create function public.report_comment(p_id bigint) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.member();
  told private.comments;
  is_owner boolean;
begin
  perform private.take_turns(me);
  select * into told from private.comments where id = p_id for update;
  select can_review into is_owner from private.members where user_id = me;
  if told.id is null or told.status not in ('shown', 'reported') or (told.user_id = me and not is_owner) then
    raise exception 'bad_request';
  end if;
  if not exists (select from private.reports where comment_id = p_id and user_id = me) then
    if not is_owner then
      delete from private.report_log where reported_at <= now() - interval '1 day';
      if (select count(*) from private.report_log where fingerprint = private.fingerprint(me)) >= 10 then
        raise exception 'too_many';
      end if;
      insert into private.report_log (fingerprint) values (private.fingerprint(me));
    end if;
    insert into private.reports (comment_id, user_id) values (p_id, me);
  end if;
  if told.cleared and not is_owner and told.status = 'shown' then return 'kept'; end if;
  update private.comments set status = 'reported' where id = p_id;
  return 'hidden';
end $$;

create function public.review_queue()
returns table (id bigint, story text, quote text, name text, body text, posted timestamptz, reason text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.reviewer();
  return query
    select c.id, c.story, c.quote, m.name, c.body, c.posted, 
      case when c.status = 'waiting' then 'new' when m.blocked then 'blocked' else 'reported' end
    from private.comments c join private.members m on m.user_id = c.user_id
    where c.status in ('waiting', 'reported')
    order by c.posted, c.id;
end $$;

-- 'approve' shows the comment and trusts its writer from now on. 'block' also stops the writer taking part,
-- and hides everything of theirs the owner hasn't approved. Using it again clears what is hidden.
create function public.review_comment(p_id bigint, p_decision text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.reviewer();
  writer uuid;
begin
  select user_id into writer from private.comments
    where id = p_id and status in ('waiting', 'reported') for update;
  if writer is null then raise exception 'bad_request'; end if;
  case p_decision
    when 'approve' then
      update private.comments set status = 'shown', cleared = true where id = p_id;
      update private.members set approved = true where user_id = writer;
    when 'remove' then
      update private.comments set status = 'removed', body = '' where id = p_id;
    when 'block' then
      if (select can_review from private.members where user_id = writer) then raise exception 'bad_request'; end if;
      update private.members set blocked = true where user_id = writer;
      insert into private.blocked_people
        select private.fingerprint(writer) where private.fingerprint(writer) is not null
        on conflict do nothing;
      update private.comments set status = 'removed', body = ''
        where user_id = writer and status in ('waiting', 'reported');
      update private.comments set status = 'reported'
        where user_id = writer and status = 'shown' and not cleared;
    else raise exception 'bad_request';
  end case;
end $$;

revoke execute on all functions in schema private from public;
revoke execute on function
  public.list_comments(text, text), public.comment_counts(text), public.add_comment(text, text, bigint, text),
  public.remove_my_comment(bigint), public.report_comment(bigint), public.review_queue(), public.review_comment(bigint, text)
from public, anon, authenticated;
grant execute on function public.list_comments(text, text), public.comment_counts(text) to anon, authenticated;
grant execute on function
  public.add_comment(text, text, bigint, text), public.remove_my_comment(bigint), public.report_comment(bigint),
  public.review_queue(), public.review_comment(bigint, text)
to authenticated;

commit;
