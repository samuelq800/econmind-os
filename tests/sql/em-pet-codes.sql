-- Disposable local cluster only. Include a preexisting award to test backfill.
\ir christmas-medals.sql
insert into private.member_medals(owner_id,medal) values('00000000-0000-0000-0000-000000000001','globe-2026');
\ir ../../supabase/migrations/20261221010000_em_pet_codes.sql
begin;
set role authenticated;
set test.uid='00000000-0000-0000-0000-000000000001';
do $$declare token uuid:=public.my_pet_code('globe-2026');begin
 if token is null or token is distinct from public.my_pet_code('globe-2026') then raise exception 'missing or unstable code';end if;
 perform set_config('test.ticket',token::text,true);
end $$;
set test.uid='00000000-0000-0000-0000-000000000003';
do $$begin
 if public.my_pet_code('globe-2026') is not null then raise exception 'cross-account code'; end if;
end $$;
reset role;
set role anon;
do $$begin
 begin perform public.my_pet_code('globe-2026');raise exception 'anonymous code read';exception when insufficient_privilege then null;end;
 if public.redeem_pet_code(current_setting('test.ticket')::uuid) is distinct from 'globe-2026'
    or public.redeem_pet_code(gen_random_uuid()) is not null then raise exception 'incorrect redemption';end if;
end $$;
rollback;
