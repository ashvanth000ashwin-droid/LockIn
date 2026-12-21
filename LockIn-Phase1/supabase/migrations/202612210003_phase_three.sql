begin;
create table public.lockin_planner (
  owner uuid not null references public.lockin_profiles(owner) on delete cascade,
  date date not null,
  mode text not null check (mode in ('recovery','exam','move','event','receipt')),
  key text not null,
  body jsonb not null check (jsonb_typeof(body)='object'),
  primary key(owner,date,mode,key)
);
alter table public.lockin_planner enable row level security;
revoke all on public.lockin_planner from public,anon,authenticated;
grant select on public.lockin_planner to authenticated;
create policy planner_owner on public.lockin_planner for select to authenticated using ((select auth.uid())=owner);

create function lockin_private.effective_blocks(uid uuid, target date)
returns table(key text,subject text,title text,start integer,minutes integer,original_minutes integer)
language sql stable set search_path='' as $$
  with v as (
    select revision from public.lockin_schedule_versions where owner=uid and effective<=target
    order by effective desc,revision desc limit 1
  ), base as (
    select b.key,b.subject,b.title,b.start::int,b.minutes::int,b.minutes::int as original_minutes,0 as rank
    from public.lockin_schedule_blocks b join v on b.revision=v.revision
    where b.owner=uid and b.day=extract(isodow from target)-1
  ), patches as (
    select p.mode,p.body,case when p.mode='recovery' then 2 else 1 end as rank
    from public.lockin_planner p where p.owner=uid and p.date=target and p.mode in ('exam','recovery')
  ), candidates as (
    select * from base
    union all
    select x.*,p.rank from patches p cross join lateral jsonb_to_recordset(p.body->'rows')
      as x(key text,subject text,title text,start int,minutes int,original_minutes int)
    union all
    select p.key,p.body->>'subject',p.body->>'title',(p.body->>'start')::int,(p.body->>'minutes')::int,(p.body->>'original_minutes')::int,3
    from public.lockin_planner p where p.owner=uid and p.date=target and p.mode='move'
  )
  select distinct on (c.key) c.key,c.subject,c.title,coalesce(o.start,c.start),coalesce(o.minutes,c.minutes),c.original_minutes
  from candidates c left join public.lockin_overrides o on o.owner=uid and o.date=target and o.key=c.key
  where o.key is not null or not exists(select 1 from patches p where p.rank>c.rank and (p.body->'removed') ? c.key)
  order by c.key,(o.key is not null and c.rank=0) desc,c.rank desc;
$$;

create or replace function lockin_private.generate_day(uid uuid,target date) returns void
language plpgsql set search_path='' as $$
declare rev int;
begin
  select revision into rev from public.lockin_schedule_versions where owner=uid and effective<=target
    order by effective desc,revision desc limit 1;
  if rev is null then return; end if;
  delete from public.lockin_missions m where m.owner=uid and m.date=target and not m.locked and not m.done
    and not exists(select 1 from lockin_private.effective_blocks(uid,target) b where b.key=m.key and b.subject<>'break');
  insert into public.lockin_missions as m(owner,date,key,revision,subject,title,start,minutes,original_minutes)
    select uid,target,b.key,rev,b.subject,b.title,b.start,b.minutes,b.original_minutes
    from lockin_private.effective_blocks(uid,target) b where b.subject<>'break'
  on conflict(owner,date,key) do update set revision=excluded.revision,subject=excluded.subject,title=excluded.title,
    start=excluded.start,minutes=excluded.minutes,original_minutes=excluded.original_minutes where not m.locked and not m.done;
end $$;

create function public.lockin_planner_action(action text,payload jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  uid uuid := auth.uid();
  today date := (now() at time zone 'Asia/Kolkata')::date;
  target date := (payload->>'date')::date;
  mode_name text := payload->>'mode';
  entry jsonb;
  entry_key text;
  source public.lockin_missions%rowtype;
  source_date date;
  source_key text;
  record_id uuid;
  duration int;
  start_at int;
begin
  if uid is null then raise exception 'Sign in to continue.'; end if;
  perform lockin_private.seed(uid);
  if action='load' then
    return jsonb_build_object(
      'plans',coalesce((select jsonb_agg(body||jsonb_build_object('date',date,'mode',mode,'key',key)) from public.lockin_planner where owner=uid and mode in ('exam','recovery')),'[]'),
      'moves',coalesce((select jsonb_agg(body||jsonb_build_object('date',date,'key',key)) from public.lockin_planner where owner=uid and mode='move'),'[]'),
      'events',coalesce((select jsonb_agg(p.body||jsonb_build_object('id',e.id)) from public.lockin_planner p join public.lockin_events e on e.owner=p.owner and e.id::text=p.key where p.owner=uid and p.mode='event'),'[]'));
  elsif action='focus' then
    record_id := (payload->>'id')::uuid;
    if record_id is null or target is null then raise exception 'Missing session identity.'; end if;
    if exists(select 1 from public.lockin_planner where owner=uid and mode='receipt' and key=record_id::text) then return '{"ok":true}'; end if;
    perform public.lockin_action('log',payload||'{"source":"focus"}');
    insert into public.lockin_planner values(uid,target,'receipt',record_id::text,'{}');
  elsif action='focus_edit' then
    update public.lockin_logs set seconds=(payload->>'seconds')::int,note=coalesce(payload->>'note','')
      where owner=uid and date=target and id=(payload->>'id')::uuid and source='focus';
    if not found then raise exception 'Focus entry was not found.'; end if;
  elsif action='event' then
    record_id := (payload->>'id')::uuid;
    duration := (payload->>'minutes')::int;
    start_at := (payload->>'start')::int;
    if start_at is not null and (duration is null or duration not between 1 and 1440) then raise exception 'Enter a duration up to 24 hours.'; end if;
    perform public.lockin_action('event',payload||jsonb_build_object('minutes',case when start_at is not null then least(duration,1440-start_at) end));
    delete from public.lockin_planner where owner=uid and mode='event' and key=record_id::text;
    insert into public.lockin_planner values(uid,target,'event',record_id::text,
      jsonb_build_object('minutes',duration,'blocking',coalesce((payload->>'blocking')::boolean,true)));
  elsif action='delete_event' then
    perform public.lockin_action('delete_event',payload);
    delete from public.lockin_planner where owner=uid and mode='event' and key=(payload->>'id')::uuid::text;
  elsif action='clear' then
    delete from public.lockin_planner where owner=uid and date>=today and mode=mode_name
      and ((mode_name in ('exam','move') and key=payload->>'key') or (mode_name='recovery' and date=target));
  elsif action='plans' then
    if mode_name is null or mode_name not in ('recovery','exam') or jsonb_typeof(payload->'plans') is distinct from 'array'
      or jsonb_array_length(payload->'plans') not between 1 and 31 then raise exception 'Invalid plan range.'; end if;
    entry_key := case when mode_name='recovery' then 'recovery' else (payload->>'key')::uuid::text end;
    if entry_key is null then raise exception 'Missing plan identity.'; end if;
    if mode_name='exam' then delete from public.lockin_planner where owner=uid and mode='exam' and key=entry_key and date>=today; end if;
    for entry in select value from jsonb_array_elements(payload->'plans') loop
      target := (entry->>'date')::date;
      if target is null or target<greatest(today,date '2026-12-23') or target>date '2100-12-30'
        or jsonb_typeof(entry->'rows') is distinct from 'array' or jsonb_typeof(entry->'removed') is distinct from 'array'
        or jsonb_array_length(entry->'rows')>25 or jsonb_array_length(entry->'removed')>25 then raise exception 'Invalid plan date or blocks.'; end if;
      if exists(select 1 from public.lockin_days where owner=uid and date=target and rest) then raise exception 'A selected date is a rest day.'; end if;
      if mode_name='exam' and exists(select 1 from public.lockin_planner where owner=uid and date=target and mode='exam') then raise exception 'Another exam plan already uses this date.'; end if;
      if exists(select 1 from jsonb_to_recordset(entry->'rows') x(key text,subject text,title text,start int,minutes int,original_minutes int)
        where key is null or key !~ '^[a-z0-9-]{1,50}$' or subject is null or subject not in ('dsa','cs','stack','design')
        or title is null or length(title) not between 1 and 80 or start is null or minutes is null or original_minutes is null
        or start<0 or minutes<1 or minutes>1440 or start>1440-minutes or original_minutes not between 1 and 1440) then raise exception 'Invalid study blocks.'; end if;
      if (select count(distinct x->>'key') from jsonb_array_elements(entry->'rows') x)<>jsonb_array_length(entry->'rows') then raise exception 'Duplicate study block.'; end if;
      if exists(select 1 from jsonb_array_elements(entry->'rows') x
        join public.lockin_missions m on m.owner=uid and m.date=target and m.key=x->>'key' and (m.locked or m.done))
        or exists(select 1 from public.lockin_missions m where m.owner=uid and m.date=target and (m.locked or m.done) and (entry->'removed') ? m.key)
        then raise exception 'A mission has started. Refresh and preview again.'; end if;
      insert into public.lockin_planner values(uid,target,mode_name,entry_key,entry)
      on conflict(owner,date,mode,key) do update set body=excluded.body;
      if (select count(distinct subject) from lockin_private.effective_blocks(uid,target) where subject in ('dsa','cs'))<>2 then raise exception 'Keep both daily priorities.'; end if;
      if exists (
        select 1 from lockin_private.effective_blocks(uid,target) a
        join lockin_private.effective_blocks(uid,target) b on a.key<>b.key and a.start<b.start+b.minutes and b.start<a.start+a.minutes
        where exists(select 1 from jsonb_array_elements(entry->'rows') x where x->>'key'=a.key)
      ) or exists (
        select 1 from jsonb_to_recordset(entry->'rows') x(key text,start int,minutes int)
        join public.lockin_missions m on m.owner=uid and m.date=target and (m.locked or m.done)
          and x.start<m.start+m.minutes and m.start<x.start+x.minutes
      ) or exists (
        select 1 from jsonb_to_recordset(entry->'rows') x(start int,minutes int)
        join public.lockin_events e on e.owner=uid and not e.done and e.start is not null and e.date between target-1 and target
        left join public.lockin_planner p on p.owner=uid and p.mode='event' and p.key=e.id::text
        where coalesce((p.body->>'blocking')::boolean,true)
          and e.start+(e.date-target)*1440<x.start+x.minutes
          and x.start<e.start+(e.date-target)*1440+coalesce((p.body->>'minutes')::int,e.minutes)
      ) then raise exception 'The schedule changed or contains a conflict. Refresh and preview again.'; end if;
    end loop;
  elsif action='move' then
    source_date := (payload->>'source_date')::date;
    source_key := payload->>'source_key';
    start_at := (payload->>'start')::int;
    duration := (payload->>'minutes')::int;
    if source_date is null or target is null or source_date>=today or source_date<date '2026-12-23'
      or target<greatest(today,date '2026-12-23') or target>date '2100-12-30'
      or start_at is null or duration is null or start_at<0 or duration not between 1 and 1440 or start_at>1440-duration then raise exception 'Choose a missed session and a valid catch-up slot.'; end if;
    if exists(select 1 from public.lockin_days where owner=uid and date in (target,source_date) and rest) then raise exception 'Choose active study days.'; end if;
    perform lockin_private.generate_day(uid,source_date);
    select * into source from public.lockin_missions where owner=uid and date=source_date and key=source_key;
    if source.key is null or source.done or source.subject='gym' or source.key like 'catch-%' then raise exception 'This session cannot be rescheduled.'; end if;
    entry_key := 'catch-'||md5(source_date::text||'/'||source_key);
    if exists(select 1 from public.lockin_planner where owner=uid and mode='move' and key=entry_key) then raise exception 'Already rescheduled.'; end if;
    if exists(select 1 from lockin_private.effective_blocks(uid,target) b where b.start<start_at+duration and start_at<b.start+b.minutes)
      or exists(select 1 from public.lockin_missions m where m.owner=uid and m.date=target and (m.locked or m.done) and m.start<start_at+duration and start_at<m.start+m.minutes)
      or exists(select 1 from public.lockin_events e left join public.lockin_planner p on p.owner=e.owner and p.mode='event' and p.key=e.id::text
        where e.owner=uid and not e.done and e.start is not null and coalesce((p.body->>'blocking')::boolean,true)
        and e.date between target-1 and target and e.start+(e.date-target)*1440<start_at+duration
        and start_at<e.start+(e.date-target)*1440+coalesce((p.body->>'minutes')::int,e.minutes)) then raise exception 'That catch-up slot is occupied.'; end if;
    insert into public.lockin_planner values(uid,target,'move',entry_key,jsonb_build_object('source_date',source_date,
      'source_key',source_key,'subject',source.subject,'title',left('Catch up: '||source.title,80),'start',start_at,'minutes',duration,'original_minutes',source.original_minutes));
  elsif action='adjust' then
    entry_key := payload->>'key';
    if target is null or target<greatest(today,date '2026-12-23') or target>date '2100-12-30'
      or exists(select 1 from public.lockin_missions where owner=uid and date=target and key=entry_key and (locked or done))
      or not exists(select 1 from lockin_private.effective_blocks(uid,target) where key=entry_key) then raise exception 'This block cannot be changed.'; end if;
    if coalesce((payload->>'reset')::boolean,false) then
      delete from public.lockin_overrides where owner=uid and date=target and key=entry_key;
    else
      start_at := (payload->>'start')::int;
      duration := (payload->>'minutes')::int;
      if start_at is null or duration is null or start_at<0 or duration not between 1 and 1440 or start_at>1440-duration then raise exception 'Enter a valid same-day slot.'; end if;
      if exists(select 1 from lockin_private.effective_blocks(uid,target) b where b.key<>entry_key and b.start<start_at+duration and start_at<b.start+b.minutes)
        or exists(select 1 from public.lockin_missions m where m.owner=uid and m.date=target and m.key<>entry_key and (m.locked or m.done) and m.start<start_at+duration and start_at<m.start+m.minutes)
        then raise exception 'That block overlaps another schedule block.'; end if;
      if not coalesce((payload->>'allow_conflict')::boolean,false) and exists(
        select 1 from public.lockin_events e left join public.lockin_planner p on p.owner=uid and p.mode='event' and p.key=e.id::text
        where e.owner=uid and not e.done and e.start is not null and coalesce((p.body->>'blocking')::boolean,true)
        and e.date between target-1 and target and e.start+(e.date-target)*1440<start_at+duration
        and start_at<e.start+(e.date-target)*1440+coalesce((p.body->>'minutes')::int,e.minutes)
      ) then raise exception 'That block overlaps a blocking commitment.'; end if;
      insert into public.lockin_overrides values(uid,target,entry_key,(payload->>'start')::smallint,(payload->>'minutes')::smallint)
      on conflict(owner,date,key) do update set start=excluded.start,minutes=excluded.minutes;
    end if;
  else raise exception 'Unsupported planner action.';
  end if;
  return '{"ok":true}';
end $$;
revoke all on function public.lockin_planner_action(text,jsonb) from public,anon;
grant execute on function public.lockin_planner_action(text,jsonb) to authenticated;
commit;
