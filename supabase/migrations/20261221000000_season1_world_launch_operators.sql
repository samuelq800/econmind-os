-- Restrict the existing Season 1 decision API only; no season or lobby writes.
begin;

create function private.can_control_season1_world_launch(p_user_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $fn$
  select coalesce(p_user_id in (
    'ffc87a95-f535-4781-9c2d-c2fac962ea9e'::uuid,
    '1396ed21-aef3-4827-a2b9-dd25d4be21a7'::uuid
  ), false)
  and public.is_superme_platform_admin(p_user_id) is true
  and exists (
    select 1 from public.profiles as p
    where p.user_id = p_user_id
      and p.platform_role = 'platform_admin'
      and p.account_status = 'active'
  );
$fn$;
revoke all on function private.can_control_season1_world_launch(uuid)
  from public, anon, authenticated, service_role;

create function public.get_season1_world_launch_access()
returns boolean
language sql stable security definer set search_path = ''
as $fn$
  select auth.uid() is not null
    and auth.role() = 'authenticated'
    and (auth.jwt()->>'is_anonymous') is distinct from 'true'
    and private.can_control_season1_world_launch(auth.uid());
$fn$;
revoke all on function public.get_season1_world_launch_access()
  from public, anon, authenticated, service_role;
grant execute on function public.get_season1_world_launch_access() to authenticated;

create or replace function public.require_season1_world_launch_admin()
returns void
language plpgsql stable security definer set search_path = ''
as $fn$
begin
  if public.get_season1_world_launch_access() is distinct from true then
    raise exception 'Season 1 launch operator access is required' using errcode = '42501';
  end if;
end;
$fn$;
revoke all on function public.require_season1_world_launch_admin()
  from public, anon, authenticated, service_role;

-- Refuse to apply if the two originally designated operator accounts cannot
-- both be confirmed on this target. Do not create or elevate either account.
do $guard$
begin
  if not private.can_control_season1_world_launch('ffc87a95-f535-4781-9c2d-c2fac962ea9e'::uuid)
     or not private.can_control_season1_world_launch('1396ed21-aef3-4827-a2b9-dd25d4be21a7'::uuid)
  then
    raise exception 'The two designated Season 1 operators are not verified' using errcode = '55000';
  end if;
end;
$guard$;

commit;
