\set ON_ERROR_STOP on
-- Disposable cluster only. No external network, accounts or production credentials.
\ir em-pet-codes.sql
alter table auth.users add column deleted_at timestamptz, add column banned_until timestamptz;
\ir ../../supabase/migrations/20261221210000_christmas_letters.sql
\ir ../../supabase/migrations/20261221211000_em_pet_link.sql
\ir ../../supabase/migrations/20261221212000_christmas_member_board.sql
begin;
-- Pin row defaults too. These overrides are rolled back with this fixture.
alter table private.member_medals alter column earned_at set default current_setting('test.clock')::timestamptz;
alter table private.em_pet_links alter column approved_at set default current_setting('test.clock')::timestamptz,
  alter column expires_at set default (current_setting('test.clock')::timestamptz+interval '180 days');
do $clock$
declare fn regprocedure;
begin
  for fn in select p.oid::regprocedure from pg_proc p where p.proname in
    ('get_christmas_modes','christmas_recipient_2026','my_christmas_letter_2026',
     'claim_christmas_delivery_2026','approve_em_pet','sync_em_pet','my_em_pet_links','pet_active_owner') loop
    execute replace(pg_get_functiondef(fn),'now()', 'current_setting(''test.clock'')::timestamptz');
  end loop;
  if (select count(*) from pg_class where relnamespace='private'::regnamespace
    and relname in ('christmas_letters_2026','em_pet_links') and relrowsecurity)<>2 then
    raise exception 'Missing private table policies'; end if;
end $clock$;
set test.clock='2026-12-18 23:59:59+08';
set test.uid='00000000-0000-0000-0000-000000000003';
set test.beta='no';
set role anon;
do $$begin
 if public.christmas_post_status_2026() is distinct from '{"memorial":false,"christmas":false,"post2026":true}'::jsonb then
   raise exception 'Unexpected public status outside the season'; end if;
 begin perform public.member_christmas_board_2026(); raise exception 'guest feed';exception when insufficient_privilege then null;end;
 begin perform public.my_christmas_letter_2026(true); raise exception 'guest read'; exception when insufficient_privilege then null;end;
 begin perform public.approve_em_pet(repeat('a',64),0);raise exception 'guest link';exception when insufficient_privilege then null;end;
 begin perform public.claim_christmas_delivery_2026();raise exception 'guest award';exception when insufficient_privilege then null;end;
end$$;
set role authenticated;
do $$begin
 begin perform public.seal_christmas_letter_2026('early');raise exception 'early';exception when insufficient_privilege then null;end;
 begin perform 1 from private.em_pet_links;raise exception 'direct link table';exception when insufficient_privilege then null;end;
 begin perform 1 from private.christmas_letters_2026;raise exception 'direct letters';exception when insufficient_privilege then null;end;
end$$;
set test.clock='2026-12-19 00:00+08';

do $$declare receipt jsonb;begin
 if public.christmas_post_status_2026() is distinct from '{"memorial":false,"christmas":true,"post2026":true}'::jsonb
   or public.get_christmas_modes() is distinct from '{"memorial":false,"christmas":true}'::jsonb then
   raise exception 'Unexpected public status during the season'; end if;
 begin perform public.seal_christmas_letter_2026(repeat('a',121));raise exception 'oversize';exception when invalid_parameter_value then null;end;
 begin perform public.seal_christmas_letter_2026('   ');raise exception 'empty';exception when invalid_parameter_value then null;end;
 receipt:=public.seal_christmas_letter_2026(' Happy   holidays ');
 if receipt->>'sealed' is distinct from 'true' or receipt is distinct from public.seal_christmas_letter_2026('Happy holidays')
    or public.my_christmas_letter_2026(true)->>'message' is not null then raise exception 'early read';end if;
 begin perform public.seal_christmas_letter_2026('overwrite'); raise exception 'overwrite';exception when unique_violation then null;end;
 begin perform public.publish_christmas_wish('sharing');raise exception 'non-Beta sharing';exception when insufficient_privilege then null;end;
end$$;
reset role;
insert into auth.users(id,is_anonymous) values ('00000000-0000-0000-0000-000000000006',false);
insert into public.profiles(user_id,account_status) values ('00000000-0000-0000-0000-000000000006','active');
set role authenticated;
set test.uid='00000000-0000-0000-0000-000000000001';
do $$begin
 begin perform public.post_member_christmas_wish_2026('scrubbed');raise exception 'admin-deleted wish restored';exception when unique_violation then null;end;
end $$;
-- A legacy approved Beta post and a private letter cannot appear on the new board.
set test.uid='00000000-0000-0000-0000-000000000006';
set test.beta='yes';
select set_config('test.old_id',public.publish_christmas_wish('Beta only')->>'id',true);
set test.uid='00000000-0000-0000-0000-000000000003';
set test.beta='no';
do $$declare w jsonb; begin
 if public.member_christmas_board_2026(true)::text like '%Beta only%' then raise exception 'older audience changed';end if;
 begin perform public.heart_member_christmas_wish_2026(current_setting('test.old_id')::uuid);
   raise exception 'old heart';exception when invalid_parameter_value then null;end;
 w:=public.post_member_christmas_wish_2026('  Merry   Christmas  ');
 if w->>'content' is distinct from 'Merry Christmas' or w->>'wide' is distinct from 'true'
   or w is distinct from public.post_member_christmas_wish_2026('Merry Christmas') then raise exception 'member receipt %',w;end if;
 perform set_config('test.new_id',w->>'id',true);
 begin perform public.post_member_christmas_wish_2026('overwrite');raise exception 'second wish';exception when unique_violation then null;end;
end$$;
set test.uid='00000000-0000-0000-0000-000000000002';
do $$begin
 begin perform public.member_christmas_board_2026(); raise exception 'anonymous read'; exception when insufficient_privilege then null;end;
 begin perform public.post_member_christmas_wish_2026('visitor');raise exception 'anon write';exception when insufficient_privilege then null;end;
end$$;
set test.uid='00000000-0000-0000-0000-000000000006';
do $$declare w uuid:=current_setting('test.new_id')::uuid;board jsonb:=public.member_christmas_board_2026();
begin
 if board::text not like '%Merry Christmas%' or board::text like '%Happy holidays%'
   or board::text like '%Beta only%' or board::text like '%00000000-%' then raise exception 'feed isolation %',board;end if;
 if public.withdraw_member_christmas_wish_2026(w) or public.heart_member_christmas_wish_2026(w)<>1
    or public.heart_member_christmas_wish_2026(w)<>1 then raise exception 'hearts';end if;
 perform set_config('test.beta','yes',true);
 if public.member_christmas_board_2026(true)::text not like '%Beta only%' then raise exception 'old Beta data';end if;
 perform public.post_member_christmas_wish_2026('Fresh permission');
 if public.member_christmas_board_2026()::text not like '%Fresh permission%' then raise exception 'wide post';end if;
end$$;
set test.uid='00000000-0000-0000-0000-000000000003';
set test.beta='no';
do $$begin
 if not public.withdraw_member_christmas_wish_2026(current_setting('test.new_id')::uuid)
   then raise exception 'remove missing';end if;
 if public.member_christmas_board_2026()::text like '%Merry Christmas%' or
   public.member_christmas_board_2026()->>'removed' is distinct from 'true' then raise exception 'withdraw';end if;
 begin perform public.post_member_christmas_wish_2026('new post');raise exception 'repost';exception when unique_violation then null;end;
end$$;
set test.uid='00000000-0000-0000-0000-000000000002';
do $$begin
 begin perform public.seal_christmas_letter_2026('test');raise exception 'anonymous';exception when insufficient_privilege then null;end;
end$$;
set test.uid='00000000-0000-0000-0000-000000000001';
do $$begin
 if public.my_christmas_letter_2026(true)->>'sealed'<>'false' then raise exception 'other letter';end if;
 perform public.seal_christmas_letter_2026('Erase me');
 perform public.erase_christmas_letter_2026();
 if public.my_christmas_letter_2026(false)->>'sealed'<>'false' then raise exception 'erase';end if;
end$$;
set test.uid='00000000-0000-0000-0000-000000000003';
set test.clock='2026-12-24 23:59:59+08';
do $$begin
 begin perform public.claim_christmas_delivery_2026();raise exception 'early award';exception when insufficient_privilege then null;end;
end$$;
set test.clock='2026-12-25 00:00+08';
do $$declare receipt jsonb; begin
 if public.my_christmas_letter_2026(false)->>'message' is not null or
 public.my_christmas_letter_2026(true)->>'message' is distinct from 'Happy holidays' then raise exception 'wrong message';end if;
 receipt:=public.claim_christmas_delivery_2026();
 if receipt is distinct from public.claim_christmas_delivery_2026() or
 jsonb_array_length(receipt->'medals')<>1 or public.my_pet_code('globe-2026') is null then raise exception 'award';end if;
end$$;
reset role;
do $$begin
 if exists(select from private.christmas_wishes where content='Happy holidays') then raise exception 'published private letter';end if;
end$$;
update private.christmas_tv set enabled=false;
set role authenticated;
do $$begin
 begin perform public.claim_christmas_delivery_2026(); raise exception 'disabled';exception when insufficient_privilege then null;end;
end$$;
reset role;
update private.christmas_tv set enabled=true;
set test.superme='yes';
select public.set_memorial_mode(true);
set role authenticated;
do $$begin
 begin perform public.seal_christmas_letter_2026('test');raise exception 'memorial';exception when insufficient_privilege then null;end;
end$$;
reset role;
select public.set_memorial_mode(false);
set test.superme='no';
set test.clock='2027-01-02 00:00+08';
set role authenticated;
do $$begin
 begin perform public.member_christmas_board_2026();raise exception 'board did not close';exception when insufficient_privilege then null;end;
 begin perform public.post_member_christmas_wish_2026('late');raise exception 'late post';exception when insufficient_privilege then null;end;
end$$;
do $$begin
 begin perform public.my_christmas_letter_2026(true); raise exception 'expiry';exception when insufficient_privilege then null;end;
 begin perform public.claim_christmas_delivery_2026(); raise exception 'late claim';exception when insufficient_privilege then null;end;
end$$;
reset role;
do $$declare job text;begin
 select command into strict job from cron.jobs where name='econmind-letters-2026-expiry';
 execute replace(job,'now()', 'current_setting(''test.clock'')::timestamptz');
 if exists(select from private.christmas_letters_2026) or exists(select from cron.jobs where name='econmind-letters-2026-expiry')
 or (select count(*) from private.member_medals)<>2 then raise exception 'cleanup';end if;
end$$;

-- Independent, scoped device link, including old-code compatibility and revocation.
set test.clock='2026-12-25 10:00+08';
select set_config('test.until',(extract(epoch from current_setting('test.clock')::timestamptz)::bigint+600)::text,true);
select set_config('test.key',current_setting('test.until')||'.'||repeat('b',64),true);
select set_config('test.challenge',encode(sha256(convert_to(current_setting('test.key'),'UTF8')),'hex'),true);
set role anon;
do $$begin
 if public.sync_em_pet(current_setting('test.key'))->>'status' is distinct from 'pending' then raise exception 'initial sync';end if;
end$$;
set role authenticated;
do $$declare c text:=current_setting('test.challenge');t bigint:=current_setting('test.until')::bigint; begin
 begin perform public.approve_em_pet(c,t-601);raise exception 'stale';exception when insufficient_privilege then null;end;
 begin perform public.approve_em_pet(c,t+601);raise exception 'too long';exception when insufficient_privilege then null;end;
 if not public.approve_em_pet(c,t) then raise exception 'approval';end if;
 if not public.approve_em_pet(c,t) then raise exception 'duplicate';end if;
 if jsonb_array_length(public.my_em_pet_links())<>1 then raise exception 'listing';end if;
end$$;
set test.uid='00000000-0000-0000-0000-000000000001';
do $$begin
 if public.approve_em_pet(current_setting('test.challenge'),current_setting('test.until')::bigint)
 or public.disconnect_em_pet(current_setting('test.challenge')) or public.my_em_pet_links()<>'[]'::jsonb then raise exception 'wrong user';end if;
end$$;
set role anon;
do $$begin
 if public.sync_em_pet(current_setting('test.key')) is distinct from '{"status":"connected","charms":["globe-2026"]}'::jsonb then raise exception 'unexpected desktop response'; end if;
end$$;
reset role;
update auth.users set banned_until='2027-01-15' where id='00000000-0000-0000-0000-000000000003';
do $$begin
 if public.sync_em_pet(current_setting('test.key'))->>'status'<>'disconnected' then raise exception 'ban';end if;
end$$;
update auth.users set banned_until=null;
set test.uid='00000000-0000-0000-0000-000000000003';
set role authenticated;
do $$begin
 if not public.disconnect_em_pet(current_setting('test.challenge')) or
 public.approve_em_pet(current_setting('test.challenge'),current_setting('test.until')::bigint)
 or public.sync_em_pet(current_setting('test.key'))->>'status'<>'disconnected' then raise exception 'revoke';end if;
end$$;
reset role;
-- Desktop sign-out, unconfirmed approval expiry, quota and old-client compatibility.
set test.uid='00000000-0000-0000-0000-000000000003';
set test.clock='2026-12-25 10:00+08';
set role authenticated;
do $$declare
  stamp bigint:=current_setting('test.until')::bigint;
  k text:=stamp||'.'||repeat('d',64);
  c text:=encode(sha256(convert_to(k,'UTF8')),'hex');
begin
  if current_setting('test.challenge')<>'7b8e7c57a90579f4ba817314da7caebc3146d7d4e3b6463f430d2a2f9326ce9a' then
    raise exception 'desktop contract diverged';
  end if;
  perform public.approve_em_pet(c,stamp);
  if public.sync_em_pet(k)->>'status'<>'connected' then raise exception 'cannot sync';end if;
  if not public.unlink_em_pet(k) then raise exception 'desktop unlink';end if;
  if public.sync_em_pet(k)->>'status'<>'disconnected' then raise exception 'unlink ineffective';end if;
  for i in 1..10 loop
    perform public.approve_em_pet(lpad(i::text,64,'0'),stamp);
  end loop;
  begin perform public.approve_em_pet(repeat('a',64),stamp);raise exception 'quota';exception when program_limit_exceeded then null;end;
  if public.my_pet_code('globe-2026') is null then raise exception 'legacy lost';end if;
end$$;
set test.clock='2026-12-25 10:10:00+08';
do $$begin
 if public.my_em_pet_links()<>'[]'::jsonb then raise exception 'expired unfinished approvals';end if;
end$$;
reset role;
update auth.users set deleted_at=current_setting('test.clock')::timestamptz where id='00000000-0000-0000-0000-000000000003';
set role authenticated;
do $$begin
 begin perform public.claim_christmas_delivery_2026();raise exception 'deleted owner';exception when insufficient_privilege then null;end;
 begin perform public.member_christmas_board_2026();raise exception 'deleted account feed';exception when insufficient_privilege then null;end;
end$$;
reset role;
rollback;
