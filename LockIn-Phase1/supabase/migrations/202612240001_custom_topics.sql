-- Custom learning topics: let CS Fundamentals, System Design and Full Stack log
-- topics outside the fixed roadmap, the way DSA logs problems. Additive: existing
-- rows, roadmap topics and DSA problems keep their current rules.
begin;
do $$
declare constraint_name text;
begin
  for constraint_name in
    select c.conname from pg_constraint c
    where c.conrelid='public.lockin_learning_items'::regclass and c.contype='c' and pg_get_constraintdef(c.oid) like '%milestone%'
  loop
    execute format('alter table public.lockin_learning_items drop constraint %I',constraint_name);
  end loop;
end $$;
alter table public.lockin_learning_items add constraint lockin_learning_items_kind_check
  check (kind in ('problem','topic','milestone','custom'));
alter table public.lockin_learning_items add constraint lockin_learning_items_identity_check
  check ((subject='dsa' and kind='problem' and topic_key is null and difficulty is not null) or
         (subject<>'dsa' and kind in ('topic','milestone') and topic_key is not null and difficulty is null) or
         (subject<>'dsa' and kind='custom' and topic_key is null and difficulty is null));

create or replace function public.lockin_learning_action(action text, payload jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path=''
as $$
declare
  uid uuid := auth.uid();
  today date := (now() at time zone 'Asia/Kolkata')::date;
  record_id uuid;
  expected integer;
  current_item public.lockin_learning_items%rowtype;
  catalog public.lockin_learning_catalog%rowtype;
  next_date date;
  stage integer;
  link text := coalesce(payload->>'url','');
begin
  if uid is null then raise exception 'Sign in to continue.'; end if;
  if action is null or action not in ('load','item','delete_item','review','resource','delete_resource') then raise exception 'Unsupported learning action.'; end if;
  perform lockin_private.seed(uid); -- Existing profile-row lock serializes changes for this owner.
  if action='load' then
    return jsonb_build_object(
      'items',(select coalesce(jsonb_agg(to_jsonb(i)-'owner' order by i.subject,i.group_name,i.title),'[]') from public.lockin_learning_items i where owner=uid),
      'resources',(select coalesce(jsonb_agg(to_jsonb(r)-'owner' order by r.subject,r.title),'[]') from public.lockin_resources r where owner=uid));
  end if;
  record_id := (payload->>'id')::uuid;
  expected := (payload->>'expected')::integer;
  if record_id is null or expected is null or expected<0 then raise exception 'Reload and try again.'; end if;
  if action in ('item','resource') and link<>'' and
     (length(link)>2000 or link !~ '^https?://[^/@[:space:]\\]+([/:?#][^[:space:]\\]*)?$' or link ~ '[[:cntrl:]]') then
    raise exception 'Use a complete HTTP or HTTPS URL without embedded credentials.';
  end if;
  if action='item' then
    select * into current_item from public.lockin_learning_items where owner=uid and id=record_id;
    if coalesce(current_item.revision,0)<>expected then raise exception 'Learning progress changed. Reload and try again.'; end if;
    if current_item.id is not null and (current_item.subject is distinct from payload->>'subject' or current_item.kind is distinct from payload->>'kind' or current_item.topic_key is distinct from nullif(payload->>'topic_key','')) then
      raise exception 'The learning item identity cannot change.';
    end if;
    if payload->>'subject'='dsa' then
      if payload->>'group_name' is null or payload->>'group_name' not in ('Arrays & hashing','Two pointers','Sliding window','Binary search','Linked lists','Stacks & queues','Trees','Heaps','Graphs','Backtracking','Dynamic programming','Greedy','Intervals','Bit manipulation') then raise exception 'Choose a problem pattern.'; end if;
    elsif payload->>'kind'='custom' then
      -- Topics the learner adds to a non-DSA track: free title and group, no roadmap key.
      if payload->>'subject' not in ('cs','design','stack') or nullif(payload->>'topic_key','') is not null then raise exception 'Invalid learning subject or type.'; end if;
    else
      select * into catalog from public.lockin_learning_catalog where topic_key=payload->>'topic_key';
      if catalog.topic_key is null or catalog.subject is distinct from payload->>'subject' or catalog.kind is distinct from payload->>'kind'
         or catalog.title is distinct from payload->>'title' or catalog.group_name is distinct from payload->>'group_name' then raise exception 'Choose a roadmap topic.'; end if;
    end if;
    next_date := nullif(payload->>'next_review','')::date;
    -- First completion starts the 1-day interval. Editing notes preserves the current cycle.
    if payload->>'status'='completed' and coalesce(current_item.status,'')<>'completed' and next_date is null then next_date:=today+1; end if;
    stage := case when payload->>'status'='completed' and coalesce(current_item.status,'')<>'completed' then 0
                  when next_date is distinct from current_item.next_review then 0 else coalesce(current_item.review_stage,0) end;
    insert into public.lockin_learning_items as i(owner,id,subject,kind,topic_key,title,group_name,difficulty,status,confidence,notes,url,minutes,next_review,review_stage,revision)
      values(uid,record_id,payload->>'subject',payload->>'kind',nullif(payload->>'topic_key',''),btrim(payload->>'title'),btrim(payload->>'group_name'),nullif(payload->>'difficulty',''),
        payload->>'status',(payload->>'confidence')::smallint,coalesce(payload->>'notes',''),link,(payload->>'minutes')::smallint,next_date,stage,expected+1)
    on conflict(owner,id) do update set title=excluded.title,group_name=excluded.group_name,difficulty=excluded.difficulty,status=excluded.status,
      confidence=excluded.confidence,notes=excluded.notes,url=excluded.url,minutes=excluded.minutes,next_review=excluded.next_review,
      review_stage=excluded.review_stage,revision=excluded.revision,updated_at=now();
  elsif action='review' then
    select * into current_item from public.lockin_learning_items where owner=uid and id=record_id;
    if current_item.id is null or current_item.revision<>expected then raise exception 'Learning progress changed. Reload and try again.'; end if;
    if current_item.next_review is null or current_item.next_review>today then raise exception 'This revision is not due yet.'; end if;
    stage:=case when coalesce((payload->>'again')::boolean,false) then 0 else least(5,current_item.review_stage+1) end;
    next_date:=case when stage=5 then null else today+(array[1,3,7,14,30])[stage+1] end;
    update public.lockin_learning_items set review_stage=stage,next_review=next_date,last_review=today,revision=revision+1,updated_at=now() where owner=uid and id=record_id;
  elsif action='delete_item' then
    delete from public.lockin_learning_items where owner=uid and id=record_id and revision=expected;
    if not found then raise exception 'Learning progress changed. Reload and try again.'; end if;
  elsif action='resource' then
    if link='' then raise exception 'Enter a resource URL.'; end if;
    if coalesce((select revision from public.lockin_resources where owner=uid and id=record_id),0)<>expected then raise exception 'Resource changed. Reload and try again.'; end if;
    insert into public.lockin_resources as r(owner,id,subject,title,url,notes,revision)
      values(uid,record_id,payload->>'subject',btrim(payload->>'title'),link,coalesce(payload->>'notes',''),expected+1)
    on conflict(owner,id) do update set subject=excluded.subject,title=excluded.title,url=excluded.url,notes=excluded.notes,revision=excluded.revision,updated_at=now();
  elsif action='delete_resource' then
    delete from public.lockin_resources where owner=uid and id=record_id and revision=expected;
    if not found then raise exception 'Resource changed. Reload and try again.'; end if;
  end if;
  return jsonb_build_object('ok',true);
end $$;
revoke all on function public.lockin_learning_action(text,jsonb) from public,anon;
grant execute on function public.lockin_learning_action(text,jsonb) to authenticated;
commit;
