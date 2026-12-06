-- Disposable fixture contract. Execute as the dedicated approval authority.
create schema world_v2_season1_control;
revoke all on schema world_v2_season1_control from public;

create table world_v2_season1_control.approvals (
  manifest_sha256 text primary key check (manifest_sha256 ~ '^[a-f0-9]{64}$'),
  binding jsonb not null,
  issued_by name not null default session_user,
  revoked boolean not null default false
);

create table world_v2_season1_control.receipts (
  manifest_sha256 text primary key
    references world_v2_season1_control.approvals (manifest_sha256),
  executed_by name not null default session_user
);

create function world_v2_season1_control.check_receipt_deadline()
returns trigger
language plpgsql
set search_path = pg_catalog
as $commit_guard$
declare
  deadline timestamptz;
begin
  select (a.binding->>'expiresAt')::timestamptz into deadline
  from world_v2_season1_control.approvals a
  where a.manifest_sha256 = new.manifest_sha256
    and a.issued_by = 'fixture_scoped_release_issuer'
    and not a.revoked
    and a.binding->>'managerLogin' = session_user;
  if deadline is null or new.executed_by <> session_user
    or session_user <> 'fixture_scoped_migration'
    or clock_timestamp() >= deadline
    or exists (
      select from pg_auth_members m join pg_roles r on r.oid in (m.member,m.roleid)
      where r.rolname in ('fixture_scoped_migration','fixture_scoped_release_issuer',
        'fixture_scoped_installer','world_v2_season1_audit_login','world_v2_season1_audit_owner')
    )
  then
    raise exception 'SCOPED_DIRECT_COMMIT_APPROVAL_EXPIRED_OR_UNBOUND'
      using errcode = '42501';
  end if;
  return new;
end
$commit_guard$;

revoke all on function world_v2_season1_control.check_receipt_deadline() from public;

create constraint trigger enforce_receipt_deadline
after insert on world_v2_season1_control.receipts
deferrable initially deferred
for each row execute function world_v2_season1_control.check_receipt_deadline();

grant usage on schema world_v2_season1_control to fixture_scoped_migration;
grant select, maintain on world_v2_season1_control.approvals to fixture_scoped_migration;
grant insert (manifest_sha256) on world_v2_season1_control.receipts to fixture_scoped_migration;
