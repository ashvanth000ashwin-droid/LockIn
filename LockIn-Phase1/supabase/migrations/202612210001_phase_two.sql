-- Additive Phase 2 migration. Does not recreate or modify Phase 1 tables/functions.
begin;
create table public.lockin_learning_catalog (
  topic_key text primary key,
  subject text not null check (subject in ('cs','design','stack')),
  kind text not null check (kind in ('topic','milestone')),
  group_name text not null,
  title text not null
);
insert into public.lockin_learning_catalog(topic_key,subject,kind,group_name,title) values
  ('cs-0-0','cs','topic','OS','Processes and threads'),
  ('cs-0-1','cs','topic','OS','CPU scheduling'),
  ('cs-0-2','cs','topic','OS','Concurrency and synchronization'),
  ('cs-0-3','cs','topic','OS','Deadlocks'),
  ('cs-0-4','cs','topic','OS','Virtual memory'),
  ('cs-0-5','cs','topic','OS','File systems'),
  ('cs-1-0','cs','topic','DBMS','Relational modeling and SQL'),
  ('cs-1-1','cs','topic','DBMS','Keys and normalization'),
  ('cs-1-2','cs','topic','DBMS','Indexes and query plans'),
  ('cs-1-3','cs','topic','DBMS','Transactions and ACID'),
  ('cs-1-4','cs','topic','DBMS','Isolation and locking'),
  ('cs-1-5','cs','topic','DBMS','Replication and recovery'),
  ('cs-2-0','cs','topic','Computer Networks','TCP/IP layers'),
  ('cs-2-1','cs','topic','Computer Networks','IP addressing and routing'),
  ('cs-2-2','cs','topic','Computer Networks','TCP and UDP'),
  ('cs-2-3','cs','topic','Computer Networks','DNS and HTTP'),
  ('cs-2-4','cs','topic','Computer Networks','TLS and HTTPS'),
  ('cs-2-5','cs','topic','Computer Networks','Congestion and flow control'),
  ('cs-3-0','cs','topic','OOP','Classes and encapsulation'),
  ('cs-3-1','cs','topic','OOP','Inheritance and composition'),
  ('cs-3-2','cs','topic','OOP','Polymorphism and interfaces'),
  ('cs-3-3','cs','topic','OOP','Abstraction'),
  ('cs-3-4','cs','topic','OOP','SOLID principles'),
  ('cs-3-5','cs','topic','OOP','Object modeling practice'),
  ('design-0-0','design','topic','LLD','Requirements and use cases'),
  ('design-0-1','design','topic','LLD','UML and object relationships'),
  ('design-0-2','design','topic','LLD','API and class design'),
  ('design-0-3','design','topic','LLD','Concurrency and error handling'),
  ('design-1-0','design','topic','HLD','Capacity estimation'),
  ('design-1-1','design','topic','HLD','Load balancing and caching'),
  ('design-1-2','design','topic','HLD','Partitioning and replication'),
  ('design-1-3','design','topic','HLD','Consistency and availability'),
  ('design-1-4','design','topic','HLD','Queues and event-driven systems'),
  ('design-1-5','design','topic','HLD','Observability and reliability'),
  ('design-2-0','design','topic','Design patterns','Factory and builder'),
  ('design-2-1','design','topic','Design patterns','Strategy and observer'),
  ('design-2-2','design','topic','Design patterns','Adapter and decorator'),
  ('design-2-3','design','topic','Design patterns','Repository and dependency injection'),
  ('design-3-0','design','topic','Case studies','Design a URL shortener'),
  ('design-3-1','design','topic','Case studies','Design a chat service'),
  ('design-3-2','design','topic','Case studies','Design a news feed'),
  ('design-3-3','design','topic','Case studies','Design a booking system'),
  ('stack-0-0','stack','topic','Web foundations','Semantic HTML and accessibility'),
  ('stack-0-1','stack','topic','Web foundations','Responsive CSS layouts'),
  ('stack-0-2','stack','topic','Web foundations','JavaScript and async programming'),
  ('stack-0-3','stack','topic','Web foundations','TypeScript and type modeling'),
  ('stack-0-4','stack','topic','Web foundations','HTTP and browser fundamentals'),
  ('stack-1-0','stack','topic','Frontend','React components and state'),
  ('stack-1-1','stack','topic','Frontend','Forms and validation'),
  ('stack-1-2','stack','topic','Frontend','Routing and data fetching'),
  ('stack-1-3','stack','topic','Frontend','Frontend testing'),
  ('stack-2-0','stack','topic','Backend','REST API and validation'),
  ('stack-2-1','stack','topic','Backend','Authentication and authorization'),
  ('stack-2-2','stack','topic','Backend','Database schema and migrations'),
  ('stack-2-3','stack','topic','Backend','Backend tests and error handling'),
  ('stack-3-0','stack','topic','Delivery','Git and code review'),
  ('stack-3-1','stack','topic','Delivery','CI and deployment'),
  ('stack-3-2','stack','topic','Delivery','Monitoring and performance'),
  ('stack-4-0','stack','milestone','Project milestones','Portfolio: define scope and acceptance criteria'),
  ('stack-4-1','stack','milestone','Project milestones','Portfolio: build responsive UI'),
  ('stack-4-2','stack','milestone','Project milestones','Portfolio: connect API and database'),
  ('stack-4-3','stack','milestone','Project milestones','Portfolio: add authentication and tests'),
  ('stack-4-4','stack','milestone','Project milestones','Portfolio: deploy and document');

create table public.lockin_learning_items (
  owner uuid not null references public.lockin_profiles(owner) on delete cascade,
  id uuid not null,
  subject text not null check (subject in ('dsa','cs','design','stack')),
  kind text not null check (kind in ('problem','topic','milestone')),
  topic_key text references public.lockin_learning_catalog(topic_key),
  title text not null check (length(btrim(title)) between 1 and 160),
  group_name text not null check (length(btrim(group_name)) between 1 and 80),
  difficulty text check (difficulty in ('Easy','Medium','Hard')),
  status text not null check (status in ('not-started','in-progress','completed')),
  confidence smallint not null default 0 check (confidence between 0 and 5),
  notes text not null default '' check (length(notes) <= 4000),
  url text not null default '' check (length(url) <= 2000),
  minutes smallint not null default 15 check (minutes between 5 and 120),
  next_review date check (next_review between date '2000-01-01' and date '2100-12-31'),
  review_stage smallint not null default 0 check (review_stage between 0 and 5),
  last_review date,
  revision integer not null default 1 check (revision > 0),
  updated_at timestamptz not null default now(),
  primary key (owner,id),
  unique (owner,topic_key),
  check ((subject='dsa' and kind='problem' and topic_key is null and difficulty is not null) or
         (subject<>'dsa' and kind in ('topic','milestone') and topic_key is not null and difficulty is null))
);
create index on public.lockin_learning_items(owner,next_review) where next_review is not null;
create table public.lockin_resources (
  owner uuid not null references public.lockin_profiles(owner) on delete cascade,
  id uuid not null,
  subject text not null check (subject in ('dsa','cs','design','stack')),
  title text not null check (length(btrim(title)) between 1 and 160),
  url text not null check (length(url) between 1 and 2000),
  notes text not null default '' check (length(notes) <= 4000),
  revision integer not null default 1 check (revision > 0),
  updated_at timestamptz not null default now(),
  primary key(owner,id)
);
alter table public.lockin_learning_catalog enable row level security;
revoke all on public.lockin_learning_catalog from public,anon,authenticated;
grant select on public.lockin_learning_catalog to authenticated;
create policy read_catalog on public.lockin_learning_catalog for select to authenticated using (true);
do $$
declare table_name text;
begin
  foreach table_name in array array['lockin_learning_items','lockin_resources'] loop
    execute format('alter table public.%I enable row level security',table_name);
    execute format('revoke all on public.%I from public,anon,authenticated',table_name);
    execute format('grant select on public.%I to authenticated',table_name);
    execute format('create policy own_rows on public.%I for select to authenticated using ((select auth.uid())=owner)',table_name);
  end loop;
end $$;

create function public.lockin_learning_action(action text, payload jsonb default '{}'::jsonb) returns jsonb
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
