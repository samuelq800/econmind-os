-- A fixed two-operator allowlist based on the verified current account UIDs.
-- Hashes avoid publishing the account UUIDs; they are not authentication secrets.
-- Existing platform roles are unchanged. No account, season, seat or clock writes.
begin;

create or replace function private.can_control_season1_world_launch(p_user_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $fn$
  select coalesce(
    pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p_user_id::text, 'UTF8')), 'hex') in (
      '07fef70371dacb66e7f3bb878e5856a0c770ddae7d17c216a7e0ced84c62a3b4',
      '543f5a0d8ab3c56eaefdcb8668897c3cbf52a228099b66f80f6a00f4f8faad6a'
    )
    and public.is_superme_platform_admin(p_user_id) is true
    and exists (
      select 1 from public.profiles as p
      where p.user_id = p_user_id
        and p.platform_role = 'platform_admin'
        and p.account_status = 'active'
    ), false);
$fn$;
revoke all on function private.can_control_season1_world_launch(uuid)
  from public, anon, authenticated, service_role;

create or replace function public.get_season1_world_launch_access()
returns boolean
language sql stable security definer set search_path = ''
as $fn$
  select coalesce(
    auth.uid() is not null
    and auth.role() = 'authenticated'
    and (auth.jwt()->>'is_anonymous') is distinct from 'true'
    and private.can_control_season1_world_launch(auth.uid()), false);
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

-- A fixed allowlist, not a count of interchangeable administrators. Abort
-- the entire migration unless both verified operator identities are active.
do $guard$
begin
  if (
    select count(*) from public.profiles p
    where private.can_control_season1_world_launch(p.user_id)
  ) <> 2 then
    raise exception 'The two designated Season 1 operators are not verified' using errcode = '55000';
  end if;
end;
$guard$;

commit;
