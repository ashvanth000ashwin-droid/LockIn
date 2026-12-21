begin;
create table public.lockin_weekly_reviews (
  owner uuid not null references public.lockin_profiles(owner) on delete cascade,
  week date not null check (extract(isodow from week)=1 and week between date '2026-12-21' and date '2100-12-27'),
  targets jsonb not null default '{}' check (jsonb_typeof(targets)='object'),
  reflection text not null default '' check (length(reflection)<=4000),
  next_goals text not null default '' check (length(next_goals)<=4000),
  revision integer not null default 1 check (revision>0),
  updated_at timestamptz not null default now(),
  primary key(owner,week)
);
alter table public.lockin_weekly_reviews enable row level security;
revoke all on public.lockin_weekly_reviews from public,anon,authenticated;
grant select on public.lockin_weekly_reviews to authenticated;
create policy weekly_review_owner on public.lockin_weekly_reviews for select to authenticated using ((select auth.uid())=owner);

create function lockin_private.valid_targets(targets jsonb) returns boolean
language sql immutable set search_path='' as $$
  select case when jsonb_typeof(targets) is distinct from 'object' then false else
    not exists(select 1 from jsonb_each(targets) item
      where item.key not in ('dsa','cs','design','stack') or
        case when jsonb_typeof(item.value)='number' and item.value::text ~ '^[0-9]{1,5}$'
             then item.value::text::int>10080 else true end)
    end;
$$;
alter table public.lockin_weekly_reviews add check (lockin_private.valid_targets(targets));

create function public.lockin_reporting_action(action text,payload jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  uid uuid:=auth.uid();
  first_day date;
  last_day date;
  report_week date;
  expected int;
begin
  if uid is null then raise exception 'Sign in to continue.'; end if;
  perform lockin_private.seed(uid);
  if action='load' then
    first_day:=(payload->>'start')::date;
    last_day:=(payload->>'end')::date;
    report_week:=(payload->>'week')::date;
    if first_day is null or last_day is null or last_day-first_day not between 0 and 402
      or first_day<date '1999-01-01' or last_day>date '2101-12-31' then raise exception 'Invalid reporting period.'; end if;
    return jsonb_build_object(
      'logs',coalesce((select jsonb_agg(to_jsonb(l)-'owner' order by date,id) from public.lockin_logs l
        where owner=uid and date between first_day and last_day),'[]'),
      'review',(select to_jsonb(r)-'owner' from public.lockin_weekly_reviews r where owner=uid and week=report_week));
  elsif action='review' then
    report_week:=(payload->>'week')::date;
    expected:=(payload->>'expected')::int;
    if expected is null or expected is distinct from coalesce((select revision from public.lockin_weekly_reviews where owner=uid and week=report_week),0)
      then raise exception 'Weekly review changed. Reload before saving.'; end if;
    insert into public.lockin_weekly_reviews(owner,week,targets,reflection,next_goals,revision)
      values(uid,report_week,payload->'targets',coalesce(payload->>'reflection',''),coalesce(payload->>'next_goals',''),expected+1)
    on conflict(owner,week) do update set targets=excluded.targets,reflection=excluded.reflection,next_goals=excluded.next_goals,
      revision=excluded.revision,updated_at=now();
    return '{"ok":true}';
  end if;
  raise exception 'Unsupported reporting action.';
end $$;

create function public.lockin_backup_action(action text,payload jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  uid uuid:=auth.uid();
  sections text[]:=array['profiles','schedule_versions','schedule_blocks','days','overrides','missions','logs',
    'workouts','exercises','events','learning_items','resources','planner','weekly_reviews'];
  section text;
  backup jsonb:=payload->'backup';
  snapshot jsonb:='{}';
  tally jsonb:='{}';
  entries jsonb;
  item jsonb;
  canonical jsonb;
  affected int;
  mode_name text:=payload->>'mode';
  keys text[];
  duplicate boolean;
begin
  if uid is null then raise exception 'Sign in to continue.'; end if;
  perform lockin_private.seed(uid);
  if action='export' then
    foreach section in array sections loop
      execute format('select coalesce(jsonb_agg(to_jsonb(r) order by to_jsonb(r)::text),''[]'') from public.%I r where owner=$1','lockin_'||section)
        into entries using uid;
      snapshot:=snapshot||jsonb_build_object(section,entries);
    end loop;
    return jsonb_build_object('format','lockin','version',1,'scope','account','owner',uid,'rows',snapshot);
  end if;
  if action is null or action not in ('preview','restore') or mode_name is null or mode_name not in ('merge','replace')
    or backup->>'format' is distinct from 'lockin' or backup->'version' is distinct from '1'::jsonb
    or backup->>'scope' is distinct from 'account' or backup->>'owner' is distinct from uid::text
    or jsonb_typeof(backup->'rows') is distinct from 'object' or octet_length(backup::text)>3500000 then
    raise exception 'Choose a supported backup from this account within 3.5 MB.';
  end if;
  if mode_name='replace' and action='restore' and payload->>'confirmation' is distinct from 'RESTORE' then
    raise exception 'Type RESTORE to replace your workspace.';
  end if;
  if (select count(*) from jsonb_object_keys(backup->'rows'))<>cardinality(sections) then raise exception 'Backup sections are invalid.'; end if;
  -- Dry runs exercise the same constraints as a real restore inside a rolled-back subtransaction.
  begin
    if mode_name='replace' then delete from public.lockin_profiles where owner=uid; end if;
    foreach section in array sections loop
      entries:=backup->'rows'->section;
      if jsonb_typeof(entries) is distinct from 'array' or jsonb_array_length(entries)>50000
        or (section='profiles' and jsonb_array_length(entries)<>1) then raise exception 'Invalid backup section: %',section; end if;
      keys:=case section
        when 'profiles' then array['owner']
        when 'schedule_versions' then array['revision']
        when 'schedule_blocks' then array['revision','day','key']
        when 'overrides' then array['date','key']
        when 'missions' then array['date','key']
        when 'logs' then array['id','date']
        when 'exercises' then array['date','ordinal']
        when 'planner' then array['date','mode','key']
        when 'weekly_reviews' then array['week']
        when 'days' then array['date']
        when 'workouts' then array['date']
        else array['id'] end;
      select count(*)<>count(distinct (select jsonb_agg(r->k order by k) from unnest(keys) k))
        into duplicate from jsonb_array_elements(entries) r;
      if duplicate then raise exception 'Duplicate IDs in backup section: %',section; end if;
      affected:=0;
      for item in select value from jsonb_array_elements(entries) loop
        if jsonb_typeof(item) is distinct from 'object' or item->>'owner' is distinct from uid::text then raise exception 'Backup contains a foreign or invalid record.'; end if;
        execute format('select to_jsonb(jsonb_populate_record(null::public.%I,$1))','lockin_'||section) into canonical using item;
        if (select array_agg(k order by k) from jsonb_object_keys(canonical) k) is distinct from
           (select array_agg(k order by k) from jsonb_object_keys(item) k) then raise exception 'Unexpected fields in backup section: %',section; end if;
        if section='planner' and (
          (item->>'mode' in ('exam','recovery') and (
            jsonb_typeof(item->'body'->'rows') is distinct from 'array' or
            jsonb_typeof(item->'body'->'removed') is distinct from 'array' or
            jsonb_typeof(item->'body'->'settings') is distinct from 'object')) or
          (item->>'mode'='move' and (item->'body'->>'subject' is null or item->'body'->>'subject' not in ('dsa','cs','stack','design')
            or not coalesce((item->'body'->>'start')::int between 0 and 1439 and
               (item->'body'->>'minutes')::int between 1 and 1440 and
               (item->'body'->>'start')::int + (item->'body'->>'minutes')::int <=1440,false)))
        ) then raise exception 'Invalid planner record.'; end if;
        if section='planner' and item->>'mode' in ('exam','recovery') then
          if exists(select 1 from jsonb_to_recordset(item->'body'->'rows') x(key text,subject text,title text,start int,minutes int,original_minutes int)
            where not coalesce(key ~ '^[a-z0-9-]{1,50}$' and subject in ('dsa','cs','stack','design')
              and length(title) between 1 and 80 and start between 0 and 1439 and minutes between 1 and 1440
              and start+minutes<=1440 and original_minutes between 1 and 1440,false)) then raise exception 'Invalid planner blocks.'; end if;
        end if;
      end loop;
      execute format('insert into public.%I select * from jsonb_populate_recordset(null::public.%I,$1) %s',
        'lockin_'||section,'lockin_'||section,case when mode_name='merge' then 'on conflict do nothing' else '' end) using entries;
      get diagnostics affected=row_count;
      tally:=tally||jsonb_build_object(section,jsonb_build_object('file',jsonb_array_length(entries),'written',affected));
    end loop;
    if not exists(select 1 from public.lockin_schedule_versions where owner=uid)
      or exists(select 1 from public.lockin_schedule_versions v where v.owner=uid and
        (select count(distinct (b.day,b.subject)) from public.lockin_schedule_blocks b where b.owner=uid and b.revision=v.revision and b.subject in ('dsa','cs'))<>14)
      or exists(select 1 from public.lockin_schedule_blocks a join public.lockin_schedule_blocks b on
        a.owner=b.owner and a.revision=b.revision and a.day=b.day and a.key<b.key and a.start<b.start+b.minutes and b.start<a.start+a.minutes
        where a.owner=uid) then raise exception 'Backup has an invalid weekly schedule.'; end if;
    if action='preview' then raise exception using errcode='LK001',message='Rollback preview'; end if;
  exception when sqlstate 'LK001' then null;
  end;
  return jsonb_build_object('ok',true,'sections',tally);
end $$;

revoke all on function public.lockin_reporting_action(text,jsonb),public.lockin_backup_action(text,jsonb) from public,anon;
grant execute on function public.lockin_reporting_action(text,jsonb),public.lockin_backup_action(text,jsonb) to authenticated;
commit;
