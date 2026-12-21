begin;
-- Qualify the focus log column so it cannot resolve to the catch-up source variable.
do $$
declare
  definition text := pg_get_functiondef('public.lockin_planner_action(text,jsonb)'::regprocedure);
  corrected text;
begin
  corrected := replace(definition, 'and source=''focus''', 'and lockin_logs.source=''focus''');
  if corrected = definition then
    raise exception 'Expected Phase 3 focus edit definition was not found.';
  end if;
  execute corrected;
end $$;
commit;
