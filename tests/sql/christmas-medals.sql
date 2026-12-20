\set ON_ERROR_STOP on
-- Disposable local cluster only. Reuse the Beta, clock, auth and cron fixtures.
\ir christmas-wishes-direct.sql
\ir ../../supabase/migrations/20261220093000_christmas_wishes_recover_legacy_slot.sql
update private.christmas_tv set starts_at='2026-12-19 00:00+08', ends_at='2026-12-27 00:00+08';
create view cron.job as select name as jobname, true as active from cron.jobs;
\ir ../../supabase/migrations/20261220140000_christmas_medals.sql

begin;
-- Inject a clock for this transaction only. Production functions never take a client clock.
do $clock$
declare fn regprocedure;
begin
  foreach fn in array array['public.get_christmas_modes()'::regprocedure,'public.claim_christmas_globe()'::regprocedure] loop
    execute replace(pg_get_functiondef(fn),'now()', 'current_setting(''test.clock'')::timestamptz');
  end loop;
  if (select ends_at from private.christmas_tv) <> timestamptz '2027-01-02 00:00+08'
    or (select count(*) from pg_class where relnamespace='private'::regnamespace and relrowsecurity
         and relname in ('member_medals','member_companions'))<>2 then raise exception 'Migration incomplete'; end if;
end $clock$;

set role anon;
do $$begin
  begin perform public.my_medal_wall(); raise exception 'Anonymous wall'; exception when insufficient_privilege then null; end;
  begin perform public.claim_christmas_globe(); raise exception 'Anonymous claim'; exception when insufficient_privilege then null; end;
end $$;
set role authenticated;
set test.uid='00000000-0000-0000-0000-000000000001';
set test.beta='yes';
set test.clock='2026-12-24 23:59:59+08';
do $$begin
  begin perform public.claim_christmas_globe(); raise exception 'Early claim'; exception when insufficient_privilege then null; end;
  begin perform 1 from private.member_medals; raise exception 'Direct access'; exception when insufficient_privilege then null; end;
  begin perform public.choose_companion('globe-2026'); raise exception 'Unowned companion'; exception when insufficient_privilege then null; end;
end $$;
set test.clock='2026-12-25 00:00+08';
do $$declare receipt jsonb;begin
  receipt:=public.claim_christmas_globe();
  if receipt is null or not receipt @> '{"selection":"latest","medals":[{"id":"globe-2026"}]}' or
    receipt is distinct from public.claim_christmas_globe() or jsonb_array_length(receipt->'medals')<>1 then
    raise exception 'Missing or duplicate medal'; end if;
  if public.choose_companion('globe-2026')->>'selection' is distinct from 'globe-2026'
    then raise exception 'Pin failed'; end if;
  perform public.choose_companion('hidden');
end $$;
set test.uid='00000000-0000-0000-0000-000000000002';
do $$begin
  if public.my_medal_wall() is not null then raise exception 'Anonymous session'; end if;
  begin perform public.claim_christmas_globe(); raise exception 'Anonymous user'; exception when insufficient_privilege then null; end;
end $$;
set test.uid='00000000-0000-0000-0000-000000000003';
set test.beta='no';
do $$begin
  if public.my_medal_wall()->'medals' is distinct from '[]'::jsonb then raise exception 'Other member visible'; end if;
  begin perform public.claim_christmas_globe(); raise exception 'Non-beta claim'; exception when insufficient_privilege then null; end;
  begin perform public.choose_companion('globe-2026'); raise exception 'Cross account selection'; exception when insufficient_privilege then null; end;
end $$;
set test.beta='yes';
set test.clock='2027-01-01 23:59:59+08';
select public.claim_christmas_globe()->>'selection';
set test.clock='2027-01-02 00:00+08';
set test.uid='00000000-0000-0000-0000-000000000001';
do $$begin
  begin perform public.claim_christmas_globe(); raise exception 'Late claim'; exception when insufficient_privilege then null; end;
  if public.my_medal_wall()->>'selection' is distinct from 'hidden' or
    public.choose_companion('latest')->'medals'->0->>'id' is distinct from 'globe-2026' then
    raise exception 'Lost companion after expiry'; end if;
end $$;
rollback;
