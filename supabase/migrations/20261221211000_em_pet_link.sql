-- EM-Pet only receives the supported charm IDs. No website session is forwarded.
begin;
create table private.em_pet_links (
  challenge text primary key check (challenge ~ '^[0-9a-f]{64}$'),
  owner_id uuid not null references auth.users(id) on delete cascade,
  confirm_until bigint not null,
  approved_at timestamptz not null default now(),
  activated_at timestamptz,
  expires_at timestamptz not null default (now()+interval '180 days'),
  revoked boolean not null default false
);
create index em_pet_links_owner on private.em_pet_links(owner_id);
alter table private.em_pet_links enable row level security;
revoke all on private.em_pet_links from public,anon,authenticated;

-- Approval is an explicit action by the signed-in website user.
create function public.approve_em_pet(p_challenge text, p_until bigint) returns boolean
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();
begin
  if not private.pet_active_owner(actor) or p_challenge is null
      or p_challenge !~ '^[0-9a-f]{64}$' or p_until is null
      or p_until <= extract(epoch from now()) or p_until > extract(epoch from now())+660 then
    raise exception 'Connection request unavailable' using errcode='42501';
  end if;
  -- Serialize the small per-account quota, including repeated browser clicks.
  perform 1 from public.profiles where user_id=actor for update;
  if exists(select from private.em_pet_links where challenge=p_challenge and owner_id=actor
      and confirm_until=p_until and not revoked) then return true; end if;
  if (select count(*) from private.em_pet_links where owner_id=actor and not revoked
      and expires_at>now() and (activated_at is not null or confirm_until>extract(epoch from now()))) >= 10 then
    raise exception 'Disconnect an old desktop first' using errcode='54000';
  end if;
  insert into private.em_pet_links(challenge,owner_id,confirm_until)
    values (p_challenge,actor,p_until) on conflict do nothing;
  return found;
end $$;

create function public.my_em_pet_links() returns jsonb
language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object('challenge',challenge,
    'active',activated_at is not null,'approved',approved_at,'expires',expires_at)
    order by approved_at desc),'[]'::jsonb)
  from private.em_pet_links where owner_id=auth.uid() and private.pet_active_owner(auth.uid())
    and not revoked and expires_at>now()
    and (activated_at is not null or confirm_until>extract(epoch from now()))
$$;

create function public.disconnect_em_pet(p_challenge text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
  update private.em_pet_links set revoked=true
    where owner_id=auth.uid() and private.pet_active_owner(auth.uid()) and challenge=p_challenge;
  return found;
end $$;

-- The desktop creates a 256-bit key. Only its SHA-256 digest reaches the browser.
-- The expiry is bound into that key. A revoked link cannot be approved again.
create function public.sync_em_pet(p_device_key text) returns jsonb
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
    (select jsonb_agg(medal order by earned_at desc,medal) from private.member_medals
       where owner_id=link.owner_id and medal in ('globe-2026')), '[]'::jsonb));
end $$;

create function public.unlink_em_pet(p_device_key text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
  if p_device_key is null or p_device_key !~ '^[0-9]{10}[.][0-9a-f]{64}$' then return false; end if;
  update private.em_pet_links set revoked=true
    where challenge=encode(sha256(convert_to(p_device_key,'UTF8')),'hex');
  return found;
end $$;

revoke all on function public.approve_em_pet(text,bigint),public.my_em_pet_links(),
 public.disconnect_em_pet(text),public.sync_em_pet(text),public.unlink_em_pet(text)
 from public,anon,authenticated;
grant execute on function public.approve_em_pet(text,bigint),public.my_em_pet_links(),
 public.disconnect_em_pet(text) to authenticated;
grant execute on function public.sync_em_pet(text),public.unlink_em_pet(text) to anon,authenticated;

select cron.schedule('econmind-pet-link-expiry','45 3 * * *',$job$
 delete from private.em_pet_links where expires_at<=now()
  or ((revoked or activated_at is null) and confirm_until<=extract(epoch from now()));
$job$);
notify pgrst, 'reload schema';
commit;
