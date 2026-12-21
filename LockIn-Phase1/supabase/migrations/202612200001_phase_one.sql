create table public.lockin_profiles (
  owner uuid primary key references auth.users(id) on delete cascade,
  schedule_start date not null default '2026-12-23',
  timezone text not null default 'Asia/Kolkata' check (timezone = 'Asia/Kolkata'),
  created_at timestamptz not null default now()
);
create table public.lockin_schedule_versions (
  owner uuid not null references public.lockin_profiles(owner) on delete cascade,
  revision integer not null check (revision > 0),
  effective date not null,
  created_at timestamptz not null default now(),
  primary key (owner, revision)
);
create index on public.lockin_schedule_versions(owner, effective desc, revision desc);
create table public.lockin_schedule_blocks (
  owner uuid not null,
  revision integer not null,
  day smallint not null check (day between 0 and 6),
  key text not null check (key ~ '^[a-z0-9-]{1,50}$'),
  subject text not null check (subject in ('dsa','cs','stack','design','gym','break')),
  title text not null check (length(btrim(title)) between 1 and 80),
  start smallint not null check (start between 0 and 1439),
  minutes smallint not null check (minutes between 1 and 1440 and start + minutes <= 1440),
  primary key (owner, revision, day, key),
  foreign key (owner, revision) references public.lockin_schedule_versions(owner, revision) on delete cascade
);
create table public.lockin_days (
  owner uuid not null references public.lockin_profiles(owner) on delete cascade,
  date date not null,
  rest boolean not null default false,
  notes text not null default '' check (length(notes) <= 4000),
  updated_at timestamptz not null default now(),
  primary key (owner, date)
);
create table public.lockin_overrides (
  owner uuid not null references public.lockin_profiles(owner) on delete cascade,
  date date not null,
  key text not null check (key ~ '^[a-z0-9-]{1,50}$'),
  start smallint not null check (start between 0 and 1439),
  minutes smallint not null check (minutes between 1 and 1440 and start + minutes <= 1440),
  primary key (owner, date, key)
);
create table public.lockin_missions (
  owner uuid not null,
  date date not null,
  key text not null,
  revision integer not null,
  subject text not null check (subject in ('dsa','cs','stack','design','gym')),
  title text not null,
  start smallint not null,
  minutes smallint not null,
  original_minutes smallint not null,
  locked boolean not null default false,
  done boolean not null default false,
  completed_at timestamptz,
  primary key (owner, date, key),
  foreign key (owner, revision) references public.lockin_schedule_versions(owner, revision) on delete cascade
);
create table public.lockin_logs (
  owner uuid not null references public.lockin_profiles(owner) on delete cascade,
  id uuid not null,
  date date not null,
  subject text not null check (subject in ('dsa','cs','stack','design')),
  seconds integer not null check (seconds between 1 and 86400),
  source text not null check (source in ('manual','focus')),
  mission_date date,
  mission_key text,
  note text not null default '' check (length(note) <= 500),
  created_at timestamptz not null default now(),
  primary key (owner, id, date),
  foreign key (owner, mission_date, mission_key) references public.lockin_missions(owner, date, key) on delete cascade,
  check ((mission_date is null) = (mission_key is null))
);
create index on public.lockin_logs(owner, date);
create table public.lockin_workouts (
  owner uuid not null references public.lockin_profiles(owner) on delete cascade,
  date date not null,
  split text not null check (split in ('Push','Pull','Legs','Rest')),
  done boolean not null default false,
  notes text not null default '' check (length(notes) <= 4000),
  primary key (owner, date)
);
create table public.lockin_exercises (
  owner uuid not null,
  date date not null,
  ordinal smallint not null check (ordinal between 1 and 50),
  name text not null check (length(btrim(name)) between 1 and 100),
  sets smallint not null check (sets between 1 and 99),
  reps text not null check (length(btrim(reps)) between 1 and 30),
  primary key (owner, date, ordinal),
  foreign key (owner, date) references public.lockin_workouts(owner, date) on delete cascade
);
create table public.lockin_events (
  owner uuid not null references public.lockin_profiles(owner) on delete cascade,
  id uuid not null,
  date date not null,
  title text not null check (length(btrim(title)) between 1 and 100),
  kind text not null check (kind in ('Deadline','Exam','Interview','Internship','Task','Event')),
  start smallint check (start between 0 and 1439),
  minutes smallint,
  notes text not null default '' check (length(notes) <= 4000),
  done boolean not null default false,
  primary key (owner, id),
  check ((start is null and minutes is null) or
         (start is not null and minutes is not null and minutes between 1 and 1440 and start + minutes <= 1440))
);
create index on public.lockin_events(owner, date);

do $$
declare table_name text;
begin
  foreach table_name in array array[
    'lockin_profiles','lockin_schedule_versions','lockin_schedule_blocks','lockin_days',
    'lockin_overrides','lockin_missions','lockin_logs','lockin_workouts','lockin_exercises','lockin_events'
  ] loop
    execute format('alter table public.%I enable row level security', table_name);
    execute format('revoke all on public.%I from public, anon, authenticated', table_name);
    execute format('grant select on public.%I to authenticated', table_name);
    execute format('create policy own_rows on public.%I for all to authenticated using ((select auth.uid()) = owner) with check ((select auth.uid()) = owner)', table_name);
  end loop;
end $$;

create schema if not exists lockin_private;
revoke all on schema lockin_private from public, anon, authenticated;

create function lockin_private.seed(uid uuid) returns void
language plpgsql set search_path = ''
as $$
begin
  insert into public.lockin_profiles(owner) values (uid) on conflict do nothing;
  perform 1 from public.lockin_profiles where owner = uid for update;
  if not exists(select 1 from public.lockin_schedule_versions where owner = uid) then
    insert into public.lockin_schedule_versions values (uid, 1, date '2026-12-23');
    insert into public.lockin_schedule_blocks(owner, revision, day, key, subject, title, start, minutes)
    select uid, 1, d.weekday, v.key, v.subject, v.title, v.start, v.minutes
    from generate_series(0,6) as d(weekday)
    cross join lateral (values
      ('rest','break','Rest',1050,30), ('dsa','dsa','DSA',1080,60),
      ('gym','gym','Gym',1140,120), ('dinner','break','Dinner',1260,30),
      ('rotation',case when d.weekday in (0,2,4,5) then 'stack' else 'design' end,
                  case when d.weekday in (0,2,4,5) then 'Full Stack' else 'System Design' end,1290,60),
      ('cs','cs','CS Fundamentals',1350,30)
    ) v(key,subject,title,start,minutes);
  end if;
end $$;

create function lockin_private.generate_day(uid uuid, target date) returns void
language plpgsql set search_path = ''
as $$
declare
  rev integer;
  dow integer := extract(isodow from target) - 1;
begin
  select revision into rev from public.lockin_schedule_versions
    where owner = uid and effective <= target order by effective desc, revision desc limit 1;
  if rev is null then return; end if;
  delete from public.lockin_missions m where m.owner=uid and m.date=target and not m.locked and not m.done
    and not exists (select 1 from public.lockin_schedule_blocks b where b.owner=uid and b.revision=rev and b.day=dow and b.key=m.key and b.subject<>'break');
  insert into public.lockin_missions as m(owner,date,key,revision,subject,title,start,minutes,original_minutes)
    select uid,target,b.key,rev,b.subject,b.title,coalesce(o.start,b.start),coalesce(o.minutes,b.minutes),b.minutes
    from public.lockin_schedule_blocks b
    left join public.lockin_overrides o on o.owner=uid and o.date=target and o.key=b.key
    where b.owner=uid and b.revision=rev and b.day=dow and b.subject<>'break'
  on conflict (owner,date,key) do update
    set revision=excluded.revision, subject=excluded.subject, title=excluded.title,
        start=excluded.start, minutes=excluded.minutes, original_minutes=excluded.original_minutes
    where not m.locked and not m.done;
end $$;

create function public.lockin_action(action text, payload jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  kolkata_today date := (now() at time zone 'Asia/Kolkata')::date;
  target date := coalesce((payload->>'date')::date, kolkata_today);
  effective_date date;
  latest integer;
  block_key text := payload->>'key';
  record_id uuid;
  item jsonb;
  log_day date;
  workout_split text;
  log_subject text;
  linked_date date;
  linked_key text;
  duration integer;
  total_seconds integer;
begin
  if uid is null then raise exception 'Sign in to continue.'; end if;
  if target < date '2000-01-01' or target > date '2100-12-31' then raise exception 'Unsupported date.'; end if;
  if action not in ('load','schedule','mission','lock','override','day','workout','log','delete_log','event','delete_event') then
    raise exception 'Unsupported action.';
  end if;
  perform lockin_private.seed(uid);
  if target between date '2026-12-23' and kolkata_today then
    perform lockin_private.generate_day(uid,target);
  end if;

  if action = 'load' then
    return jsonb_build_object(
      'versions', (select jsonb_agg(jsonb_build_object('effective',v.effective,'revision',v.revision,'blocks',
        (select coalesce(jsonb_agg(to_jsonb(b) - 'owner' - 'revision' order by b.day,b.start),'[]')
         from public.lockin_schedule_blocks b where b.owner=uid and b.revision=v.revision))
        order by v.effective,v.revision) from public.lockin_schedule_versions v
        where v.owner=uid and v.revision=(select max(w.revision) from public.lockin_schedule_versions w where w.owner=uid and w.effective=v.effective)),
      'missions', (select coalesce(jsonb_agg((to_jsonb(m)-'owner') || jsonb_build_object('id',m.date::text || '/' || m.key)),'[]') from public.lockin_missions m where owner=uid and (locked or done or date=target)),
      'days', (select coalesce(jsonb_object_agg(date,jsonb_build_object('rest',rest,'notes',notes)),'{}') from public.lockin_days where owner=uid),
      'overrides', (select coalesce(jsonb_agg(to_jsonb(o)-'owner'),'[]') from public.lockin_overrides o where owner=uid),
      'logs', (select coalesce(jsonb_agg(to_jsonb(l)-'owner' order by created_at desc),'[]') from public.lockin_logs l where owner=uid and date between target - (extract(isodow from target)::int - 1) and target + (7 - extract(isodow from target)::int)),
      'gym', (select coalesce(jsonb_object_agg(w.date,(to_jsonb(w)-'owner'-'date') || jsonb_build_object('exercises',
        (select coalesce(jsonb_agg(to_jsonb(e)-'owner'-'date'-'ordinal' order by e.ordinal),'[]') from public.lockin_exercises e where e.owner=uid and e.date=w.date))),'{}') from public.lockin_workouts w where w.owner=uid and w.date=target),
      'events', (select coalesce(jsonb_agg(to_jsonb(e)-'owner' order by date,start),'[]') from public.lockin_events e where owner=uid)
    );
  elsif action = 'schedule' then
    effective_date := (payload->>'effective')::date;
    if effective_date is null or effective_date < greatest(kolkata_today, date '2026-12-23') or effective_date > date '2100-12-31' then
      raise exception 'Choose an effective date on or after the first editable day.';
    end if;
    select max(revision) into latest from public.lockin_schedule_versions where owner=uid;
    if latest is distinct from (payload->>'expected')::int then raise exception 'The timetable changed. Reload it and try again.'; end if;
    if jsonb_typeof(payload->'blocks') is distinct from 'array' or jsonb_array_length(payload->'blocks') > 140 then raise exception 'Invalid weekly blocks.'; end if;
    insert into public.lockin_schedule_versions(owner,revision,effective) values(uid,latest+1,effective_date);
    insert into public.lockin_schedule_blocks(owner,revision,day,key,subject,title,start,minutes)
      select uid,latest+1,b.day,b.key,b.subject,btrim(b.title),b.start,b.minutes
      from jsonb_to_recordset(payload->'blocks') as b(day smallint,key text,subject text,title text,start smallint,minutes smallint);
    if (select count(distinct (day,subject)) from public.lockin_schedule_blocks where owner=uid and revision=latest+1 and subject in ('dsa','cs')) <> 14 then
      raise exception 'Every weekday needs a DSA block and a CS Fundamentals block.';
    end if;
    if exists(select 1 from public.lockin_schedule_blocks a join public.lockin_schedule_blocks b
        on b.owner=a.owner and b.revision=a.revision and b.day=a.day and a.key<b.key
        and a.start<b.start+b.minutes and b.start<a.start+a.minutes
        where a.owner=uid and a.revision=latest+1) then raise exception 'Weekly blocks overlap.'; end if;
  elsif action in ('mission','lock') then
    if target > kolkata_today or target < date '2026-12-23' then raise exception 'This study day has not started.'; end if;
    if exists(select 1 from public.lockin_days where owner=uid and date=target and rest) then raise exception 'This date is a study rest day.'; end if;
    if action='mission' then
      update public.lockin_missions set done=(payload->>'done')::boolean, locked=true,
        completed_at=case when (payload->>'done')::boolean then coalesce(completed_at,now()) else null end
        where owner=uid and date=target and key=block_key and subject<>'gym';
    else
      update public.lockin_missions set locked=true where owner=uid and date=target and key=block_key and subject<>'gym';
    end if;
    if not found then raise exception 'Study mission was not found.'; end if;
  elsif action = 'override' then
    if target < greatest(kolkata_today,date '2026-12-23') then raise exception 'Past timetable blocks are locked.'; end if;
    select revision into latest from public.lockin_schedule_versions where owner=uid and effective<=target order by effective desc, revision desc limit 1;
    if not exists(select 1 from public.lockin_schedule_blocks where owner=uid and revision=latest
      and day=extract(isodow from target)-1 and key=block_key) then raise exception 'Block was not found.'; end if;
    if exists(select 1 from public.lockin_missions where owner=uid and date=target and key=block_key and locked) then raise exception 'This mission has started.'; end if;
    if (payload->>'reset')::boolean is true then
      delete from public.lockin_overrides where owner=uid and date=target and key=block_key;
    else
      insert into public.lockin_overrides(owner,date,key,start,minutes) values
        (uid,target,block_key,(payload->>'start')::smallint,(payload->>'minutes')::smallint)
      on conflict(owner,date,key) do update set start=excluded.start, minutes=excluded.minutes;
    end if;
  elsif action = 'day' then
    if target < date '2026-12-23' then raise exception 'The study routine has not started.'; end if;
    if target < kolkata_today and (payload->>'rest')::boolean is distinct from
      coalesce((select rest from public.lockin_days where owner=uid and date=target),false) then raise exception 'Past rest-day settings are locked.'; end if;
    if (payload->>'rest')::boolean and exists(select 1 from public.lockin_missions where owner=uid and date=target and locked and subject<>'gym')
      and not exists(select 1 from public.lockin_days where owner=uid and date=target and rest) then raise exception 'This day already has study activity.'; end if;
    insert into public.lockin_days values(uid,target,coalesce((payload->>'rest')::boolean,false),coalesce(payload->>'notes',''),now())
      on conflict(owner,date) do update set rest=excluded.rest,notes=excluded.notes,updated_at=now();
  elsif action = 'workout' then
    if target > kolkata_today then raise exception 'This workout date has not started.'; end if;
    workout_split := payload->>'split';
    if jsonb_typeof(payload->'exercises') is distinct from 'array' or jsonb_array_length(payload->'exercises') > 50 then raise exception 'Use up to 50 exercises.'; end if;
    insert into public.lockin_workouts values(uid,target,workout_split,
      case when workout_split='Rest' then false else coalesce((payload->>'done')::boolean,false) end,coalesce(payload->>'notes',''))
      on conflict(owner,date) do update set split=excluded.split,done=excluded.done,notes=excluded.notes;
    delete from public.lockin_exercises where owner=uid and date=target;
    insert into public.lockin_exercises(owner,date,ordinal,name,sets,reps)
      select uid,target,x.ord::smallint,btrim(x.entry->>'name'),(x.entry->>'sets')::smallint,btrim(x.entry->>'reps')
      from jsonb_array_elements(payload->'exercises') with ordinality x(entry,ord);
    if workout_split<>'Rest' and ((payload->>'done')::boolean or jsonb_array_length(payload->'exercises')>0) then
      update public.lockin_missions set locked=true where owner=uid and date=target and subject='gym';
    end if;
  elsif action = 'log' then
    record_id := (payload->>'id')::uuid;
    log_subject := payload->>'subject';
    linked_date := (payload->>'mission_date')::date;
    linked_key := payload->>'mission_key';
    if jsonb_typeof(payload->'entries') is distinct from 'array' or jsonb_array_length(payload->'entries') not between 1 and 8
      or coalesce(payload->>'source','') not in ('manual','focus') then raise exception 'Invalid study log.'; end if;
    if payload->>'source'='manual' and (jsonb_array_length(payload->'entries')<>1 or payload->'entries'->0->>'date' is distinct from target::text) then
      raise exception 'Manual entries must match the selected date.';
    end if;
    if linked_key is not null then
      if not exists(select 1 from public.lockin_missions where owner=uid and date=linked_date and key=linked_key and subject=log_subject) then
        raise exception 'The linked study mission was not found.';
      end if;
      update public.lockin_missions set locked=true where owner=uid and date=linked_date and key=linked_key;
    end if;
    select sum((value->>'seconds')::integer) into total_seconds from jsonb_array_elements(payload->'entries');
    if total_seconds not between 1 and 86400 then raise exception 'Log up to 24 hours per entry.'; end if;
    for item in select value from jsonb_array_elements(payload->'entries') loop
      log_day := (item->>'date')::date;
      duration := (item->>'seconds')::int;
      if log_day > kolkata_today or log_day < date '2026-12-23' then raise exception 'Choose an active study date.'; end if;
      insert into public.lockin_logs(owner,id,date,subject,seconds,source,mission_date,mission_key,note)
        values(uid,record_id,log_day,log_subject,duration,payload->>'source',linked_date,linked_key,coalesce(payload->>'note',''))
        on conflict(owner,id,date) do update set seconds=excluded.seconds,subject=excluded.subject,note=excluded.note,
          mission_date=excluded.mission_date,mission_key=excluded.mission_key
        where lockin_logs.source='manual' and excluded.source='manual';
    end loop;
  elsif action='delete_log' then
    delete from public.lockin_logs where owner=uid and id=(payload->>'id')::uuid and date=target;
  elsif action='event' then
    insert into public.lockin_events(owner,id,date,title,kind,start,minutes,notes,done)
      values(uid,(payload->>'id')::uuid,target,btrim(payload->>'title'),payload->>'kind',
        (payload->>'start')::smallint,(payload->>'minutes')::smallint,coalesce(payload->>'notes',''),coalesce((payload->>'done')::boolean,false))
      on conflict(owner,id) do update set date=excluded.date,title=excluded.title,kind=excluded.kind,
        start=excluded.start,minutes=excluded.minutes,notes=excluded.notes,done=excluded.done;
  elsif action='delete_event' then
    delete from public.lockin_events where owner=uid and id=(payload->>'id')::uuid;
  end if;
  return jsonb_build_object('ok',true);
end $$;
revoke all on function public.lockin_action(text,jsonb) from public, anon;
grant execute on function public.lockin_action(text,jsonb) to authenticated;

