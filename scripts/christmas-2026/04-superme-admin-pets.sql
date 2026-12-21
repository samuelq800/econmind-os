-- 04 / 04 · EconMind OS · Superme 桌宠补充。请在 03-verify.sql 核实 PASS 后由同一项目管理员整份运行。
-- 与前 3 份配套，仅新增 20261221230000，无需重跑 02。确认目标项目、备份和审核结果。
-- 仅调用平台既有 Superme 判断，不修改用户、指定名单、兑换码或勋章，不预先领取礼物。
-- 任一检查失败会使事务回滚。结果应为 PASS，所有状态均为 true。请勿同时运行单项迁移。
begin;
set local lock_timeout='5s';
set local statement_timeout='45s';
do $superme_install$
declare src text;
begin
  if not pg_try_advisory_xact_lock(20261221210000::bigint) then
    raise exception 'Another Christmas installation is running';
  end if;
  if not exists (select 1 from pg_proc where oid=to_regprocedure('public.is_superme_platform_admin(uuid)')
      and prorettype='boolean'::regtype)
    or to_regclass('private.superme_platform_admins') is null
    or public.christmas_post_status_2026()->>'post2026' is distinct from 'true' then
    raise exception 'STOP: confirm the target Superme directory and the Christmas schema';
  end if;
  if (select count(*) from supabase_migrations.schema_migrations m
       join (values
        ('20261221210000','christmas_letters','965dcb37deec00366f80f250ea8f956564d250a88250d254fa1b9b93e8abebe1'),
        ('20261221211000','em_pet_link','5e9f1d8ccfecb5369fc62172467bc4ca7e5970fdecf2583608f3e2af362822fb'),
        ('20261221212000','christmas_member_board','cf2d96468792c87e5b9eac6ad422c44ad0363b86d7ff4a3a96dc93753cd21f61')
       ) e(version,name,digest) on m.version=e.version and m.name=e.name
       where cardinality(m.statements)=1
         and encode(sha256(convert_to(m.statements[1],'UTF8')),'hex')=e.digest) <> 3 then
    raise exception 'STOP: confirm the three original migration receipts before 04';
  end if;
  src:=replace($superme_source$-- Superme access belongs to the account, never to the person holding a code.
-- The crest is built into every client. This list is the desktop's complete
-- supported collection, independent of festive dates or future medal IDs.
begin;
do $guard$
begin
  if to_regprocedure('public.is_superme_platform_admin(uuid)') is null
     or to_regprocedure('public.christmas_post_status_2026()') is null
     or to_regprocedure('public.sync_em_pet(text)') is null
     or to_regprocedure('public.my_medal_wall()') is null
     or to_regprocedure('public.choose_companion(text)') is null
     or to_regprocedure('private.pet_active_owner(uuid)') is null then
    raise exception 'Check the platform Superme role and Christmas post prerequisites';
  end if;
end $guard$;

create function private.em_pet_collection(p_owner uuid)
returns table(charm text, earned_at timestamptz)
language sql stable security definer set search_path='' as $$
  select catalog.id,m.earned_at
  from (values ('globe-2026'::text)) as catalog(id)
  left join private.member_medals m on m.owner_id=p_owner and m.medal=catalog.id
  where private.pet_active_owner(p_owner) and
    (m.owner_id is not null or public.is_superme_platform_admin(p_owner) is true)
$$;
revoke all on function private.em_pet_collection(uuid) from public,anon,authenticated;

-- Keep real awards and claim receipts separate. Never manufacture a permanent
-- medal, timestamp or transferable code for a temporary role entitlement.
create or replace function public.my_medal_wall() returns jsonb
language sql stable security definer set search_path='' as $$
  with owner as (select auth.uid() as id),
  pets as (select * from private.em_pet_collection((select id from owner)))
  select jsonb_build_object(
    'owner',o.id,
    'selection',case when c.selection in ('latest','hidden')
      or exists(select from private.member_medals m where m.owner_id=o.id and m.medal=c.selection)
      or exists(select from pets where charm=c.selection) then c.selection else 'latest' end,
    'medals',coalesce((select jsonb_agg(jsonb_build_object('id',m.medal,'earned',m.earned_at)
      order by m.earned_at desc,m.medal) from private.member_medals m where m.owner_id=o.id),'[]'::jsonb),
    'includedPets',coalesce((select jsonb_agg(charm order by charm) from pets where earned_at is null),'[]'::jsonb))
  from owner o left join private.member_companions c on c.owner_id=o.id
  where private.pet_active_owner(o.id)
$$;

create or replace function public.choose_companion(p_selection text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid := auth.uid();
begin
  if not private.pet_active_owner(actor) or p_selection is null or
     (p_selection not in ('latest','hidden') and not exists
       (select from private.member_medals where owner_id=actor and medal=p_selection)
       and not exists (select from private.em_pet_collection(actor) where charm=p_selection)) then
    raise exception 'Unavailable companion' using errcode='42501';
  end if;
  insert into private.member_companions(owner_id,selection) values(actor,p_selection)
    on conflict(owner_id) do update set selection=excluded.selection;
  return public.my_medal_wall();
end $$;

-- Only the owner of the previously approved link is considered. Never use
-- the requester role or an owner ID supplied by the desktop.
create or replace function public.sync_em_pet(p_device_key text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare link private.em_pet_links;
  stamp bigint;
begin
  if p_device_key is null or p_device_key !~ '^[0-9]{10}[.][0-9a-f]{64}$' then
    return '{"status":"disconnected"}'::jsonb;
  end if;
  stamp:=split_part(p_device_key,'.',1)::bigint;
  select * into link from private.em_pet_links
    where challenge=encode(sha256(convert_to(p_device_key,'UTF8')),'hex') and confirm_until=stamp
    for update;
  if not found and stamp>extract(epoch from now()) then
    return '{"status":"pending"}'::jsonb;
  end if;
  if link.owner_id is null or link.revoked or link.expires_at<=now()
    or (link.activated_at is null and stamp<=extract(epoch from now()))
    or not private.pet_active_owner(link.owner_id) then
    return '{"status":"disconnected"}'::jsonb;
  end if;
  if link.activated_at is null then
    update private.em_pet_links set activated_at=now() where challenge=link.challenge;
  end if;
  return jsonb_build_object('status','connected','charms',coalesce(
    (select jsonb_agg(p.charm order by p.earned_at desc nulls last,p.charm)
       from private.em_pet_collection(link.owner_id) p), '[]'::jsonb));
end $$;

revoke all on function public.my_medal_wall(),public.choose_companion(text),
  public.sync_em_pet(text) from public,anon,authenticated;
grant execute on function public.my_medal_wall(),public.choose_companion(text) to authenticated;
grant execute on function public.sync_em_pet(text) to anon,authenticated;
notify pgrst,'reload schema';
commit;
$superme_source$, E'\r\n', E'\n');
  if encode(sha256(convert_to(src,'UTF8')),'hex') <> 'bbe1a0faaf28f2aca615a7cdddd5f0b1ed4f32c7fc488678287a9028da5c34c1' then
    raise exception 'STOP: Superme migration checksum mismatch';
  end if;
  if exists (select 1 from supabase_migrations.schema_migrations where version='20261221230000') then
    if not exists (select from supabase_migrations.schema_migrations where version='20261221230000'
        and name='superme_pet_access' and statements=array[src]) then
      raise exception 'STOP: conflicting 20261221230000 history';
    end if;
    return;
  end if;
  if to_regprocedure('private.em_pet_collection(uuid)') is not null then
    raise exception 'STOP: unexpected existing pet helper';
  end if;
  execute left(split_part(src,E'\nbegin;\n',2),-length(E'commit;\n'));
  insert into supabase_migrations.schema_migrations(version,name,statements)
    values('20261221230000','superme_pet_access',array[src]);
end $superme_install$;

do $superme_verify$
begin
  if (select count(*) from pg_proc p where p.oid in
       ('public.my_medal_wall()'::regprocedure,'public.choose_companion(text)'::regprocedure,
        'public.sync_em_pet(text)'::regprocedure,'private.em_pet_collection(uuid)'::regprocedure)
       and p.prosecdef and 'search_path=""'=any(p.proconfig)
       and has_function_privilege('anon',p.oid,'EXECUTE')=(p.proname='sync_em_pet')
       and has_function_privilege('authenticated',p.oid,'EXECUTE')=(p.proname<>'em_pet_collection')
       and (case when p.proname='em_pet_collection'
         then strpos(p.prosrc,'public.is_superme_platform_admin(p_owner)')>0
         else strpos(p.prosrc,'private.em_pet_collection(')>0 end)) <> 4 then
    raise exception 'STOP: role or RPC verification failed';
  end if;
end $superme_verify$;
commit;
select 'PASS' as result, '20261221230000' as version,
  exists(select 1 from supabase_migrations.schema_migrations where version='20261221230000'
    and encode(sha256(convert_to(statements[1],'UTF8')),'hex')='bbe1a0faaf28f2aca615a7cdddd5f0b1ed4f32c7fc488678287a9028da5c34c1') as ledger_ok,
  not has_function_privilege('authenticated','private.em_pet_collection(uuid)','EXECUTE') as private_helper_ok,
  not has_function_privilege('anon','public.my_medal_wall()','EXECUTE') as owner_only_wall_ok,
  public.christmas_post_status_2026()->>'post2026'='true' as post_ready;
