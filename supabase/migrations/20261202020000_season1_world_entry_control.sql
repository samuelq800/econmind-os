-- World player entry is separate from the team lobby and simulation clock.
create table public.season1_world_entry_control (
  season_code text primary key check (season_code = 'season-1'),
  state text not null check (state in ('preparing', 'open', 'paused')),
  revision integer not null default 0 check (revision >= 0),
  changed_at timestamptz not null default clock_timestamp(),
  changed_by uuid
);

insert into public.season1_world_entry_control (season_code, state)
values ('season-1', 'preparing');

alter table public.season1_world_entry_control enable row level security;
revoke all on public.season1_world_entry_control from public, anon, authenticated;

create table public.season1_world_testers (
  user_id uuid primary key references auth.users(id) on delete cascade,
  added_by uuid,
  added_at timestamptz not null default clock_timestamp()
);
alter table public.season1_world_testers enable row level security;
revoke all on public.season1_world_testers from public, anon, authenticated, service_role;
-- Restricted rollout insertion leaves added_by null. The administrator RPC records the actor.
grant select (user_id), insert (user_id) on public.season1_world_testers to service_role;

create function public.get_season1_world_entry_control()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_result jsonb;
begin
  if auth.uid() is null or not exists (
    select 1 from public.profiles where user_id = auth.uid() and account_status = 'active'
  ) then
    raise exception 'An active account is required' using errcode = '42501';
  end if;
  select jsonb_build_object('state', state, 'revision', revision, 'changedAt', changed_at,
    'isTester', exists(select 1 from public.season1_world_testers where user_id = auth.uid()))
    into strict v_result
    from public.season1_world_entry_control where season_code = 'season-1';
  return v_result;
end;
$$;

create function public.set_season1_world_entry_control(p_state text, p_expected_revision integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_control public.season1_world_entry_control%rowtype;
begin
  if auth.uid() is null or public.is_platform_admin(auth.uid()) is distinct from true or not exists (
    select 1 from public.profiles where user_id = auth.uid() and account_status = 'active'
  ) then
    raise exception 'An active platform administrator is required' using errcode = '42501';
  end if;
  if p_state is null or p_state not in ('open', 'paused') or
    p_expected_revision is null or p_expected_revision < 0
  then
    raise exception 'Invalid World entry change' using errcode = '22023';
  end if;
  select * into strict v_control from public.season1_world_entry_control
    where season_code = 'season-1' for update;
  if v_control.revision <> p_expected_revision then
    raise exception 'World entry changed. Refresh before retrying.' using errcode = '40001';
  end if;
  if v_control.state <> p_state then
    update public.season1_world_entry_control
       set state = p_state, revision = revision + 1,
           changed_at = clock_timestamp(), changed_by = auth.uid()
     where season_code = 'season-1'
     returning * into strict v_control;
  end if;
  return jsonb_build_object('state', v_control.state, 'revision', v_control.revision,
    'changedAt', v_control.changed_at,
    'isTester', exists(select 1 from public.season1_world_testers where user_id = auth.uid()));
end;
$$;

revoke all on function public.get_season1_world_entry_control() from public, anon, authenticated;
revoke all on function public.set_season1_world_entry_control(text, integer) from public, anon, authenticated;
grant execute on function public.get_season1_world_entry_control() to authenticated;
grant execute on function public.set_season1_world_entry_control(text, integer) to authenticated;

create function public.find_season1_world_tester(p_email text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_result jsonb;
begin
  if auth.uid() is null or public.is_platform_admin(auth.uid()) is distinct from true or not exists (
    select 1 from public.profiles where user_id = auth.uid() and account_status = 'active'
  ) then
    raise exception 'An active platform administrator is required' using errcode = '42501';
  end if;
  if p_email is null or length(p_email) > 254 or strpos(p_email, '@') = 0 then
    raise exception 'A complete email address is required' using errcode = '22023';
  end if;
  select jsonb_build_object('userId', u.id, 'isTester', t.user_id is not null)
    into strict v_result
    from auth.users u join public.profiles p on p.user_id = u.id
    left join public.season1_world_testers t on t.user_id = u.id
    where lower(u.email) = lower(btrim(p_email)) and p.account_status = 'active'
      and u.is_anonymous is distinct from true;
  return v_result;
exception when no_data_found then return null;
  when too_many_rows then
    raise exception 'The email does not identify exactly one active account' using errcode = '22023';
end;
$$;

create function public.set_season1_world_tester(p_user_id uuid, p_allowed boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or public.is_platform_admin(auth.uid()) is distinct from true or not exists (
    select 1 from public.profiles where user_id = auth.uid() and account_status = 'active'
  ) then
    raise exception 'An active platform administrator is required' using errcode = '42501';
  end if;
  if p_user_id is null or p_allowed is null then
    raise exception 'Invalid tester selection' using errcode = '22023';
  end if;
  if p_allowed then
    if not exists (
      select 1 from auth.users u join public.profiles p on p.user_id = u.id
      where u.id = p_user_id and p.account_status = 'active' and u.is_anonymous is distinct from true
    ) then
      raise exception 'Active account unavailable' using errcode = '22023';
    end if;
    insert into public.season1_world_testers(user_id, added_by)
      values (p_user_id, auth.uid()) on conflict (user_id) do nothing;
  else
    delete from public.season1_world_testers where user_id = p_user_id;
  end if;
  return p_allowed;
end;
$$;

revoke all on function public.find_season1_world_tester(text) from public, anon, authenticated;
revoke all on function public.set_season1_world_tester(uuid, boolean) from public, anon, authenticated;
grant execute on function public.find_season1_world_tester(text) to authenticated;
grant execute on function public.set_season1_world_tester(uuid, boolean) to authenticated;
