begin;
create table public.lockin_ai_conversations (
  owner uuid not null references auth.users(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  title text not null default 'New chat' check (length(btrim(title)) between 1 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (owner,id)
);
create index on public.lockin_ai_conversations(owner,updated_at desc);
alter table public.lockin_ai_conversations enable row level security;
create table public.lockin_ai_messages (
  owner uuid not null,
  conversation_id uuid not null,
  id uuid not null default gen_random_uuid(),
  position bigint generated always as identity,
  role text not null check (role in ('user','assistant')),
  status text not null check (status in ('complete','pending','failed')),
  content text not null check (length(content)<=12000),
  created_at timestamptz not null default now(),
  primary key(owner,id),
  foreign key(owner,conversation_id) references public.lockin_ai_conversations(owner,id) on delete cascade
);
create index on public.lockin_ai_messages(owner,conversation_id,position desc);
create unique index on public.lockin_ai_messages(owner,conversation_id) where status='pending';
alter table public.lockin_ai_messages enable row level security;

-- Quota history lives separately so deleting a conversation does not restore its quota.
create table lockin_private.ai_usage (
  owner uuid not null references auth.users(id) on delete cascade,
  requested_at timestamptz not null
);
create index on lockin_private.ai_usage(requested_at);
create index on lockin_private.ai_usage(owner,requested_at);
-- Internal only. The owner-owned security definer function maintains this ledger.
-- No policies grant browser roles access to it.
alter table lockin_private.ai_usage enable row level security;
revoke all on lockin_private.ai_usage from public,anon,authenticated;
do $$
declare table_name text;
begin
  foreach table_name in array array['lockin_ai_conversations','lockin_ai_messages'] loop
    execute format('revoke all on public.%I from public,anon,authenticated',table_name);
    execute format('grant select on public.%I to authenticated',table_name);
    execute format('create policy ai_owner on public.%I for select to authenticated using ((select auth.uid())=owner)',table_name);
  end loop;
end $$;

create function public.lockin_ai_action(action text,payload jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  uid uuid:=auth.uid();
  thread uuid:=(payload->>'conversation')::uuid;
  reply uuid:=(payload->>'reply')::uuid;
  message text:=btrim(payload->>'content');
  title_text text:=btrim(payload->>'title');
  created timestamptz;
  recent jsonb;
begin
  if uid is null then raise exception 'Sign in to use AI Coach.'; end if;
  if action='list' then
    return jsonb_build_object('conversations',coalesce((select jsonb_agg(to_jsonb(c)-'owner' order by updated_at desc)
      from (select * from public.lockin_ai_conversations where owner=uid order by updated_at desc limit 50) c),'[]'));
  elsif action='create' then
    perform pg_advisory_xact_lock(hashtextextended('lockin-ai-owner:'||uid::text,0));
    if (select count(*) from public.lockin_ai_conversations where owner=uid)>=50 then raise exception 'Delete an old chat before creating another.'; end if;
    insert into public.lockin_ai_conversations(owner) values(uid) returning id into thread;
    return jsonb_build_object('id',thread);
  end if;
  perform 1 from public.lockin_ai_conversations where owner=uid and id=thread for update;
  if not found then raise exception using errcode='LK404',message='Conversation not found.'; end if;
  if action='messages' then
    return jsonb_build_object('messages',coalesce((select jsonb_agg(to_jsonb(m)-'owner'-'conversation_id' order by position)
      from (select * from public.lockin_ai_messages where owner=uid and conversation_id=thread
        and position<coalesce((payload->>'before')::bigint,9223372036854775807) order by position desc limit 50) m),'[]'));
  elsif action='rename' then
    if title_text is null or length(title_text) not between 1 and 100 then raise exception 'Enter a chat name up to 100 characters.'; end if;
    update public.lockin_ai_conversations set title=title_text,updated_at=now() where owner=uid and id=thread;
  elsif action='delete' then
    delete from public.lockin_ai_conversations where owner=uid and id=thread;
  elsif action='begin' then
    if message is null or length(message) not between 1 and 2000 then raise exception 'Enter a message up to 2,000 characters.'; end if;
    if (select count(*) from public.lockin_ai_messages where owner=uid and conversation_id=thread)>=200 then raise exception 'This chat is full. Start a new chat.'; end if;
    update public.lockin_ai_messages set status='failed' where owner=uid and conversation_id=thread
      and status='pending' and created_at<now()-interval '2 minutes';
    if exists(select 1 from public.lockin_ai_messages where owner=uid and conversation_id=thread and status='pending')
      then raise exception using errcode='LK409',message='This chat already has a reply in progress.'; end if;
    perform pg_advisory_xact_lock(807450062);
    created:=clock_timestamp();
    delete from lockin_private.ai_usage where requested_at<=created-interval '24 hours';
    if (select count(*) from lockin_private.ai_usage where owner=uid)>=15
      or (select count(*) from lockin_private.ai_usage)>=60 then
      raise exception using errcode='LK430',message='AI Coach has reached its rolling daily limit. Try again later.';
    end if;
    if (select count(*) from lockin_private.ai_usage where owner=uid and requested_at>created-interval '1 minute')>=3
      or (select count(*) from lockin_private.ai_usage where requested_at>created-interval '1 minute')>=8 then
      raise exception using errcode='LK429',message='AI Coach has reached its short-term request limit.';
    end if;
    insert into lockin_private.ai_usage values(uid,created);
    select coalesce(jsonb_agg(jsonb_build_object('role',role,'content',left(content,1600)) order by position),'[]') into recent
      from (select role,content,position from public.lockin_ai_messages where owner=uid and conversation_id=thread
        and status='complete' order by position desc limit 8) m;
    insert into public.lockin_ai_messages(owner,conversation_id,role,status,content) values(uid,thread,'user','complete',message);
    insert into public.lockin_ai_messages(owner,conversation_id,role,status,content) values(uid,thread,'assistant','pending','') returning id into reply;
    update public.lockin_ai_conversations set updated_at=created where owner=uid and id=thread;
    return jsonb_build_object('reply',reply,'history',recent);
  elsif action='finish' then
    update public.lockin_ai_messages set
      status=case when coalesce((payload->>'complete')::boolean,false) and length(coalesce(message,''))>0 then 'complete' else 'failed' end,
      content=left(coalesce(message,''),12000)
      where owner=uid and conversation_id=thread and id=reply and role='assistant' and status='pending';
    if not found then raise exception using errcode='LK404',message='Reply no longer exists.'; end if;
  else raise exception 'Unsupported AI action.';
  end if;
  return '{"ok":true}';
end $$;

create function public.lockin_ai_context() returns jsonb
language sql stable security definer set search_path='' as $$
  with request as (
    select auth.uid() as uid,(now() at time zone 'Asia/Kolkata')::date as today
  ), scope as (
    select uid,today,today-(extract(isodow from today)::int-1) as week from request where uid is not null
  ), blocks as (
    select b.key,b.subject,b.start,b.minutes,false as done
    from scope s cross join lateral lockin_private.effective_blocks(s.uid,s.today) b
    where not exists(select 1 from public.lockin_missions m where m.owner=s.uid and m.date=s.today and m.key=b.key and (m.locked or m.done))
    union all
    select m.key,m.subject,m.start,m.minutes,m.done from scope s join public.lockin_missions m
      on m.owner=s.uid and m.date=s.today and (m.locked or m.done)
  )
  select jsonb_build_object(
    'date',s.today,'timezone','Asia/Kolkata','rest_day',coalesce((select rest from public.lockin_days where owner=s.uid and date=s.today),false),
    'today_blocks',(select coalesce(jsonb_agg(to_jsonb(b)-'key'),'[]') from (select * from blocks order by start limit 25) b),
    'study_history',(select coalesce(jsonb_agg(to_jsonb(l) order by date,subject),'[]') from
      (select date,subject,sum(seconds) as seconds from public.lockin_logs where owner=s.uid and date between s.today-13 and s.today group by date,subject) l),
    'weekly_targets_minutes',(select targets from public.lockin_weekly_reviews where owner=s.uid and week=s.week),
    'dsa_patterns',(select coalesce(jsonb_agg(to_jsonb(p)),'[]') from
      (select group_name as pattern,count(*) as total,count(*) filter(where status='completed') as completed from public.lockin_learning_items where owner=s.uid and subject='dsa' group by group_name) p),
    'recent_dsa',(select coalesce(jsonb_agg(to_jsonb(p)),'[]') from
      (select left(title,80) as title,group_name as pattern,difficulty,status,confidence from public.lockin_learning_items where owner=s.uid and subject='dsa' order by updated_at desc limit 8) p),
    'roadmap',(select coalesce(jsonb_agg(to_jsonb(t)),'[]') from
      (select c.subject,c.group_name,c.title,coalesce(i.status,'not-started') as status,coalesce(i.confidence,0) as confidence
       from public.lockin_learning_catalog c left join public.lockin_learning_items i on i.owner=s.uid and i.topic_key=c.topic_key
       order by c.topic_key limit 70) t),
    'due_revision_count',(select count(*) from public.lockin_learning_items where owner=s.uid and next_review<=s.today),
    'due_revisions',(select coalesce(jsonb_agg(to_jsonb(r)),'[]') from
      (select subject,left(title,80) as title,next_review,minutes from public.lockin_learning_items where owner=s.uid and next_review<=s.today order by next_review limit 10) r),
    'upcoming_commitments',(select coalesce(jsonb_agg(to_jsonb(e)),'[]') from
      (select kind,date,start,minutes from public.lockin_events where owner=s.uid and date between s.today and s.today+14 and not done order by date,start limit 14) e),
    'exam_preparation',(select coalesce(jsonb_agg(to_jsonb(p)),'[]') from
      (select b.date,b.body->'settings'->>'examDate' as exam_date,b.body->'settings'->>'subject' as subject
       from public.lockin_planner b where b.owner=s.uid and b.mode='exam' and b.date between s.today and s.today+14 order by b.date limit 14) p)
  ) from scope s;
$$;
revoke all on function public.lockin_ai_action(text,jsonb),public.lockin_ai_context() from public,anon;
grant execute on function public.lockin_ai_action(text,jsonb),public.lockin_ai_context() to authenticated;
commit;
