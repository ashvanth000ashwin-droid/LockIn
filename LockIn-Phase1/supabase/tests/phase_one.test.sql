begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select plan(13);
insert into auth.users(id,email) values
 ('11111111-1111-4111-8111-111111111111','phase-one-a@example.test'),
 ('22222222-2222-4222-8222-222222222222','phase-one-b@example.test');
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111', true);
select lives_ok($$select public.lockin_action('load','{}')$$,'first owner seeds a clean workspace');
select is((select count(*) from public.lockin_schedule_blocks),42::bigint,'one complete default week');
select is((select count(*) from public.lockin_logs),0::bigint,'no seeded study activity');
select lives_ok($$select public.lockin_action('load','{}')$$,'loading twice is safe');
select is((select count(*) from public.lockin_schedule_versions),1::bigint,'only one initial version');
select lives_ok($$select public.lockin_action('event','{"id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","date":"2026-12-23","title":"A calendar record","kind":"Task"}')$$,'owner can write through guarded RPC');
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222', true);
select is((select count(*) from public.lockin_events),0::bigint,'other owner cannot read A events');
select is((select count(*) from public.lockin_schedule_blocks),0::bigint,'other owner cannot read A schedule');
select throws_ok($$delete from public.lockin_events where owner='11111111-1111-4111-8111-111111111111'$$,'42501',null,'direct writes denied');
select lives_ok($$select public.lockin_action('delete_event','{"id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","date":"2026-12-23"}')$$,'foreign IDs have no effect');
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111', true);
select is((select count(*) from public.lockin_events),1::bigint,'A still owns the event');
select is((select count(*) from public.lockin_profiles),1::bigint,'A sees only its profile');
set local role anon;
select throws_ok($$select public.lockin_action('load','{}')$$,'42501',null,'anonymous RPC execution denied');
select * from finish();
rollback;

