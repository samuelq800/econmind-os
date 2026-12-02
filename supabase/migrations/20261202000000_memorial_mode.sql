-- Shared memorial mode. Only an active superme administrator can change it.
begin;
create table private.memorial_mode (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
insert into private.memorial_mode(singleton) values (true);
revoke all on private.memorial_mode from public, anon, authenticated;

create function public.get_memorial_mode() returns boolean
language sql stable security definer set search_path = '' as $$
  select enabled from private.memorial_mode where singleton
$$;
revoke all on function public.get_memorial_mode() from public;
grant execute on function public.get_memorial_mode() to anon, authenticated;

create function public.set_memorial_mode(p_enabled boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare actor uuid := private.require_credential_admin();
begin
  if p_enabled is null then raise exception 'Mode value is required' using errcode = '22023'; end if;
  update private.memorial_mode set enabled=p_enabled, updated_at=now(), updated_by=actor where singleton;
  insert into private.credential_audit_logs(actor, action, details)
    values (actor, 'memorial_mode_changed', jsonb_build_object('enabled', p_enabled));
  return p_enabled;
end
$$;
revoke all on function public.set_memorial_mode(boolean) from public, anon;
grant execute on function public.set_memorial_mode(boolean) to authenticated;
commit;
