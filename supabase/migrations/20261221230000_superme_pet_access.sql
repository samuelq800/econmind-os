-- Superme access belongs to the account, never to the person holding a code.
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
