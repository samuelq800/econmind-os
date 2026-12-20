-- EconMind OS 2026. The existing hourly expiry job reads ends_at dynamically.
begin;
do $guard$
begin
  if to_regclass('private.christmas_tv') is null
     or to_regprocedure('public.publish_christmas_wish(text)') is null
     or to_regprocedure('public.has_econmind_beta_access()') is null
     or to_regprocedure('private.christmas_member()') is null then
    raise exception 'Missing EconMind Christmas prerequisites';
  end if;
  if not exists (select from cron.job where jobname='econmind-christmas-2026-expiry' and active) then
    raise exception 'Christmas expiry job is missing or inactive';
  end if;
  update private.christmas_tv set ends_at='2027-01-02 00:00+08'
    where singleton and starts_at='2026-12-19 00:00+08'
    and ends_at in ('2026-12-27 00:00+08','2027-01-02 00:00+08');
  if not found then raise exception 'Unexpected event window'; end if;
end $guard$;

create table private.member_medals (
  owner_id uuid not null references auth.users(id) on delete cascade,
  medal text not null,
  earned_at timestamptz not null default now(),
  primary key(owner_id,medal)
);
create table private.member_companions (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  selection text not null
);
alter table private.member_medals enable row level security;
alter table private.member_companions enable row level security;
revoke all on private.member_medals, private.member_companions from public,anon,authenticated;

create function public.my_medal_wall() returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('owner',auth.uid(),
    'selection',coalesce((select selection from private.member_companions where owner_id=auth.uid()),'latest'),
    'medals',coalesce((select jsonb_agg(jsonb_build_object('id',medal,'earned',earned_at)
      order by earned_at desc,medal) from private.member_medals where owner_id=auth.uid()),'[]'::jsonb))
  where exists(select from public.profiles p join auth.users u on p.user_id=u.id
    where p.user_id=auth.uid() and p.account_status='active' and u.is_anonymous=false)
$$;

-- No client-supplied owner, award, clock, or ability to grant other medals.
create function public.claim_christmas_globe() returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid := private.christmas_member();
begin
  if now() < timestamptz '2026-12-25 00:00+08' or now() >= timestamptz '2027-01-02 00:00+08'
    or public.has_econmind_beta_access() is not true then
    raise exception 'Christmas delivery unavailable' using errcode='42501';
  end if;
  insert into private.member_medals(owner_id,medal) values(actor,'globe-2026')
    on conflict do nothing;
  return public.my_medal_wall();
end $$;

create function public.choose_companion(p_selection text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid := auth.uid();
begin
  if public.my_medal_wall() is null or p_selection is null or
     (p_selection not in ('latest','hidden') and not exists
       (select from private.member_medals where owner_id=actor and medal=p_selection)) then
    raise exception 'Unavailable companion' using errcode='42501';
  end if;
  insert into private.member_companions(owner_id,selection) values(actor,p_selection)
    on conflict(owner_id) do update set selection=excluded.selection;
  return public.my_medal_wall();
end $$;
revoke all on function public.my_medal_wall(), public.claim_christmas_globe(), public.choose_companion(text)
  from public,anon,authenticated;
grant execute on function public.my_medal_wall(), public.claim_christmas_globe(), public.choose_companion(text)
  to authenticated;
notify pgrst, 'reload schema';
commit;
