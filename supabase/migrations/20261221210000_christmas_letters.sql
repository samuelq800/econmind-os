-- Applies after the 2026 medal and legacy EM-Pet code migrations.
-- Keep the public Beta feed and old clients completely independent.
begin;
do $guard$
begin
  if to_regprocedure('public.my_pet_code(text)') is null
    or not exists (select from private.christmas_tv where singleton
      and starts_at = timestamptz '2026-12-19 00:00+08'
      and ends_at = timestamptz '2027-01-02 00:00+08')
    or not exists (select from cron.job where jobname='econmind-christmas-2026-expiry' and active) then
    raise exception 'Check Christmas medals, codes, calendar and cleanup before enabling letters';
  end if;
end $guard$;

create function private.pet_active_owner(p_owner uuid) returns boolean
language sql security definer stable set search_path='' as $$
  select exists (
    select from public.profiles p join auth.users u on u.id=p.user_id
    where p.user_id=p_owner and p.account_status='active' and u.is_anonymous=false
      and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now())
  )
$$;
revoke all on function private.pet_active_owner(uuid) from public,anon,authenticated;

create table private.christmas_letters_2026 (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  message text not null check (char_length(message) between 1 and 120),
  sealed_at timestamptz not null default now()
);
alter table private.christmas_letters_2026 enable row level security;
revoke all on private.christmas_letters_2026 from public,anon,authenticated;

create function private.christmas_recipient_2026() returns uuid
language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid();
begin
  if not private.pet_active_owner(actor) or private.christmas_open() is not true
    or now() < timestamptz '2026-12-19 00:00+08'
    or now() >= timestamptz '2027-01-02 00:00+08' then
    raise exception 'Christmas is unavailable' using errcode='42501';
  end if;
  return actor;
end $$;
revoke all on function private.christmas_recipient_2026() from public,anon,authenticated;

-- Reading status on the tree never transfers the private message.
create function public.my_christmas_letter_2026(p_open boolean default false) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=private.christmas_recipient_2026();
  delivery boolean:=now() >= timestamptz '2026-12-25 00:00+08';
  letter private.christmas_letters_2026;
begin
  select * into letter from private.christmas_letters_2026 where owner_id=actor;
  return jsonb_build_object('owner',actor,'sealed',letter.owner_id is not null,
    'delivery',delivery,'message',case when delivery and p_open then letter.message end,
    'collected',exists(select from private.member_medals where owner_id=actor and medal='globe-2026'));
end $$;

create function public.seal_christmas_letter_2026(p_message text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=private.christmas_recipient_2026();
  clean text:=btrim(regexp_replace(p_message,'[[:space:][:cntrl:]]+',' ','g'));
begin
  if clean is null or char_length(clean) not between 1 and 120 then
    raise exception 'Invalid letter' using errcode='22023';
  end if;
  insert into private.christmas_letters_2026(owner_id,message) values(actor,clean)
    on conflict(owner_id) do nothing;
  if not found and not exists(select from private.christmas_letters_2026
    where owner_id=actor and message=clean) then
    raise exception 'A letter is already sealed' using errcode='23505';
  end if;
  return public.my_christmas_letter_2026(false);
end $$;

create function public.erase_christmas_letter_2026() returns boolean
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();
begin
  if not private.pet_active_owner(actor) then
    raise exception 'Account required' using errcode='42501';
  end if;
  delete from private.christmas_letters_2026 where owner_id=actor;
  return true;
end $$;

-- The public-member award is additive. No guest grants or changes to Beta posting.
create function public.claim_christmas_delivery_2026() returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=private.christmas_recipient_2026();
begin
  if now() < timestamptz '2026-12-25 00:00+08' then
    raise exception 'The delivery has not arrived' using errcode='42501';
  end if;
  insert into private.member_medals(owner_id,medal) values(actor,'globe-2026')
    on conflict do nothing;
  return public.my_medal_wall();
end $$;
revoke all on function public.my_christmas_letter_2026(boolean),
  public.seal_christmas_letter_2026(text),public.erase_christmas_letter_2026(),
  public.claim_christmas_delivery_2026() from public,anon,authenticated;
grant execute on function public.my_christmas_letter_2026(boolean),
  public.seal_christmas_letter_2026(text),public.erase_christmas_letter_2026(),
  public.claim_christmas_delivery_2026() to authenticated;

select cron.schedule('econmind-letters-2026-expiry','5 * * * *',$job$
  do $purge$begin
    if now() >= timestamptz '2027-01-02 00:00+08' then
      delete from private.christmas_letters_2026;
      perform cron.unschedule('econmind-letters-2026-expiry');
    end if;
  end $purge$;
$job$);
notify pgrst, 'reload schema';
commit;
