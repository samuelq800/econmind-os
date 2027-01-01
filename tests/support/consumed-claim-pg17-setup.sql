do $$ begin if current_user<>'fixture_admin' or current_database()<>'postgres' or not (inet_server_addr()='127.0.0.1'::inet or inet_server_addr()<<= '172.16.0.0/12'::inet) or current_setting('server_version_num')::int not between 170000 and 179999 or to_regnamespace('world_v2') is not null then raise exception 'DISPOSABLE_NATIVE_FIXTURE_REQUIRED'; end if; end $$;
create role postgres login noinherit nosuperuser nocreaterole password 'fixture-password';
create role world_v2_preopen_epoch_owner nologin noinherit nosuperuser;
create schema world_v2 authorization postgres;
set role postgres;
create table world_v2.preopen_ticket (
  world_id text primary key check (world_id = 'WORLD_POSTWAR_GCU_OPENING_20261029_V1'),
  registration_ref text unique not null check (registration_ref ~ '^[A-Z][A-Z0-9_-]{0,255}$'),
  holder_id text not null check (holder_id ~ '^[A-Z][A-Z0-9]*([_-][A-Z0-9]+)*$'),
  batch_id text not null check (batch_id ~ '^DUALADMIN_[A-F0-9]{64}$'),
  admission_ref text not null check (admission_ref ~ '^ADMISSION_[A-F0-9]{64}$'),
  capacity_binding_sha256 text not null check (capacity_binding_sha256 ~ '^[a-f0-9]{64}$'),
  target_sha256 text not null check (target_sha256 ~ '^[a-f0-9]{64}$'),
  release_sha256 text not null check (release_sha256 ~ '^[a-f0-9]{64}$'),
  witness_sha256 text not null check (witness_sha256 ~ '^[a-f0-9]{64}$'),
  instance_sha256 text not null check (instance_sha256 ~ '^[a-f0-9]{64}$'),
  login_oid oid not null, session_pid integer not null check (session_pid > 0),
  server_start timestamptz not null, backend_start timestamptz not null,
  revision bigint not null check (revision >= 0),
  ttl_ms integer not null check (ttl_ms between 1000 and 86400000),
  valid_from timestamptz not null, valid_until timestamptz not null,
  check (isfinite(valid_from) and isfinite(valid_until) and valid_from < valid_until)
);
create table world_v2.preopen_epoch_ticket (
 like world_v2.preopen_ticket including constraints,
 authority_epoch bigint not null check(authority_epoch>0),
 native_run_id bigint unique not null check(native_run_id>0),
 authority_sha256 text unique not null check(authority_sha256 ~ '^[a-f0-9]{64}$'),
 authority_until timestamptz not null,
 primary key(world_id,authority_epoch,registration_ref), unique(registration_ref),
 check(isfinite(authority_until) and authority_until>=valid_until and authority_until<=valid_from+interval '24 hours'),
 check(valid_until<=valid_from+interval '5 minutes'),
 check(valid_from=date_trunc('milliseconds',valid_from) and valid_until=date_trunc('milliseconds',valid_until) and authority_until=date_trunc('milliseconds',authority_until))
);
create table world_v2.world_head(world_id text primary key,world_version bigint,event_sequence bigint);
create table world_v2.world_writer_lease(world_id text primary key,holder_id text,fencing_token bigint,acquired_at_real timestamptz,renewed_at_real timestamptz,lease_expires_at_real timestamptz);
grant usage,create on schema world_v2 to world_v2_preopen_epoch_owner;
grant select,references(world_id,authority_epoch,registration_ref) on world_v2.preopen_epoch_ticket to world_v2_preopen_epoch_owner;
grant select,update on world_v2.world_head,world_v2.world_writer_lease to world_v2_preopen_epoch_owner;
insert into world_v2.world_head values('WORLD_POSTWAR_GCU_OPENING_20261029_V1',0,0);
insert into world_v2.preopen_epoch_ticket values('WORLD_POSTWAR_GCU_OPENING_20261029_V1','OLD_FIXTURE','HOLDER_FIXTURE','DUALADMIN_'||repeat('A',64),'ADMISSION_'||repeat('B',64),repeat('c',64),repeat('d',64),repeat('e',64),repeat('f',64),repeat('a',64),1,1,date_trunc('milliseconds',clock_timestamp()-interval '10 minutes'),date_trunc('milliseconds',clock_timestamp()-interval '9 minutes'),0,30000,date_trunc('milliseconds',clock_timestamp()-interval '3 minutes'),date_trunc('milliseconds',clock_timestamp()-interval '2 minutes'),1,12,repeat('a',64),date_trunc('milliseconds',clock_timestamp()+interval '1 hour'));
reset role;
set role world_v2_preopen_epoch_owner;
create table world_v2.preopen_epoch_registration (
 world_id text not null, authority_epoch bigint not null, registration_ref text unique not null,
 binding bytea not null check(octet_length(binding)=32), native_run_id bigint unique not null,
 primary key(world_id,authority_epoch), unique(world_id,authority_epoch,registration_ref,binding),
 foreign key(world_id,authority_epoch,registration_ref) references world_v2.preopen_epoch_ticket(world_id,authority_epoch,registration_ref)
);
create table world_v2.preopen_epoch_revocation (
 world_id text not null, authority_epoch bigint not null, revoked_at timestamptz not null,
 reason_ref text not null check(length(btrim(reason_ref)) between 1 and 256),
 primary key(world_id,authority_epoch), foreign key(world_id,authority_epoch) references world_v2.preopen_epoch_registration
);
create table world_v2.preopen_epoch_lease_fact (
 world_id text not null, authority_epoch bigint not null, ordinal bigint not null check(ordinal>0),
 registration_ref text not null, revision bigint not null, binding bytea not null,
 holder_id text not null, fencing_token bigint not null check(fencing_token=authority_epoch),
 acquired_at_real timestamptz not null, renewed_at_real timestamptz not null, lease_expires_at_real timestamptz not null,
 written_in xid8 not null default pg_current_xact_id(),
 primary key(world_id,authority_epoch,ordinal), unique(world_id,written_in),
 foreign key(world_id,authority_epoch,registration_ref,binding) references world_v2.preopen_epoch_registration(world_id,authority_epoch,registration_ref,binding),
 check((ordinal=1)=(acquired_at_real=renewed_at_real) and acquired_at_real<=renewed_at_real and renewed_at_real<lease_expires_at_real)
);
revoke all on world_v2.preopen_epoch_registration,world_v2.preopen_epoch_revocation,world_v2.preopen_epoch_lease_fact from public;
create function world_v2.preopen_epoch_clock_unstarted(p_world text)
returns boolean language plpgsql stable security definer set search_path=pg_catalog,pg_temp as $$
declare started boolean;
begin
 if p_world is distinct from 'WORLD_POSTWAR_GCU_OPENING_20261029_V1' then return false; end if;
 if to_regclass('private.season1_runtime_clock_start') is null then return true; end if;
 execute 'select exists(select 1 from private.season1_runtime_clock_start where world_id=$1)' into started using p_world;
 return started is false;
end $$;
create function world_v2.preopen_epoch_time(p_at timestamptz)
returns text language sql stable strict set search_path = pg_catalog, pg_temp as $$
  select to_char(p_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  where isfinite(p_at) and date_trunc('milliseconds',p_at) = p_at
$$;
create function world_v2.verify_preopen_epoch_issued_permit(
 p_world text,p_epoch bigint,p_ref text,p_native_run bigint,p_authority_sha256 text,p_prior jsonb)
returns boolean language plpgsql stable security definer
set search_path=pg_catalog,pg_temp set timezone='UTC' set datestyle='ISO, YMD' as $$
declare r world_v2.preopen_epoch_registration; t world_v2.preopen_epoch_ticket;
 f world_v2.preopen_epoch_lease_fact; l world_v2.world_writer_lease; actual_prior jsonb:=null;
begin
 if (session_user='postgres' and current_setting('role')='none'
  and current_setting('transaction_read_only')='on'
  and current_setting('transaction_isolation')='read committed'
  and p_world='WORLD_POSTWAR_GCU_OPENING_20261029_V1' and p_epoch>0
  and p_native_run>0 and p_authority_sha256~'^[a-f0-9]{64}$'
  and length(p_ref) between 1 and 256 and not pg_is_in_recovery()) is not true
 then raise exception 'PREOPEN_EPOCH_READBACK_SCOPE' using errcode='42501'; end if;
 if not exists(select from world_v2.preopen_epoch_ticket where world_id=p_world and authority_epoch=p_epoch
    and registration_ref=p_ref and native_run_id=p_native_run and authority_sha256=p_authority_sha256)
  or exists(select from world_v2.preopen_epoch_registration where world_id=p_world and authority_epoch>=p_epoch)
  or exists(select from world_v2.preopen_epoch_lease_fact where world_id=p_world and authority_epoch>=p_epoch)
  or world_v2.preopen_epoch_clock_unstarted(p_world) is not true or not exists(select from world_v2.world_head where world_id=p_world and world_version=0 and event_sequence=0)
 then return false; end if;
 select * into l from world_v2.world_writer_lease where world_id=p_world;
 select * into r from world_v2.preopen_epoch_registration where world_id=p_world order by authority_epoch desc limit 1;
 if r.world_id is null then
  if p_epoch<>1 or l.world_id is not null then return false; end if;
 else
  select * into strict t from world_v2.preopen_epoch_ticket where world_id=p_world and authority_epoch=r.authority_epoch and registration_ref=r.registration_ref;
  select * into strict f from world_v2.preopen_epoch_lease_fact where world_id=p_world and authority_epoch=r.authority_epoch order by ordinal desc limit 1;
  if (p_epoch=r.authority_epoch+1 and l.fencing_token=r.authority_epoch and l.holder_id=f.holder_id
   and (l.acquired_at_real,l.renewed_at_real,l.lease_expires_at_real)=(f.acquired_at_real,f.renewed_at_real,f.lease_expires_at_real)
   and l.lease_expires_at_real<=statement_timestamp() and r.registration_ref=f.registration_ref and r.binding=f.binding
   and r.native_run_id=t.native_run_id and r.binding=sha256(convert_to(to_jsonb(t)::text,'UTF8'))) is not true then return false; end if;
  actual_prior:=jsonb_build_object('authorityEpoch',r.authority_epoch::text,'authoritySha256',t.authority_sha256,
    'fencingToken',l.fencing_token::text,'nativeRunId',t.native_run_id::text,'registrationRef',r.registration_ref);
 end if;
 return (actual_prior is not distinct from p_prior);
end $$;
create function world_v2.review_preopen_epoch_issuer_checkpoint(p_world text,p_epoch bigint)
returns jsonb language plpgsql security definer
set search_path=pg_catalog,pg_temp set timezone='UTC' set datestyle='ISO, YMD' as $$
declare r world_v2.preopen_epoch_registration; t world_v2.preopen_epoch_ticket;
 a world_v2.preopen_epoch_ticket; f world_v2.preopen_epoch_lease_fact;
 l world_v2.world_writer_lease; h world_v2.world_head; now_at timestamptz;
 prior_json jsonb:=null; attempt_json jsonb:=null;
begin
 if (session_user='postgres' and current_setting('role')='none'
  and current_setting('transaction_isolation')='read committed'
  and p_world='WORLD_POSTWAR_GCU_OPENING_20261029_V1' and p_epoch>0
  and not pg_is_in_recovery()) is not true then raise exception 'PREOPEN_EPOCH_ISSUER_SCOPE' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtextextended('econmind.preopen.epoch:'||p_world,0));
 select * into l from world_v2.world_writer_lease where world_id=p_world for update;
 select * into strict h from world_v2.world_head where world_id=p_world for update;
 now_at:=date_trunc('milliseconds',clock_timestamp());
 if (h.world_version=0 and h.event_sequence=0 and world_v2.preopen_epoch_clock_unstarted(p_world)) is not true then raise exception 'PREOPEN_EPOCH_ISSUER_H0'; end if;
 select * into r from world_v2.preopen_epoch_registration where world_id=p_world order by authority_epoch desc limit 1;
 if r.world_id is null then
  if p_epoch<>1 or l.world_id is not null then raise exception 'PREOPEN_EPOCH_ISSUER_FIRST'; end if;
 else
  select * into strict t from world_v2.preopen_epoch_ticket where world_id=p_world and authority_epoch=r.authority_epoch and registration_ref=r.registration_ref;
  select * into strict f from world_v2.preopen_epoch_lease_fact where world_id=p_world and authority_epoch=r.authority_epoch order by ordinal desc limit 1;
  if (p_epoch=r.authority_epoch+1 and l.fencing_token=r.authority_epoch and l.holder_id=f.holder_id
    and (l.acquired_at_real,l.renewed_at_real,l.lease_expires_at_real)=(f.acquired_at_real,f.renewed_at_real,f.lease_expires_at_real)
    and l.lease_expires_at_real<=now_at and r.registration_ref=f.registration_ref and r.binding=f.binding
    and r.native_run_id=t.native_run_id and r.binding=sha256(convert_to(to_jsonb(t)::text,'UTF8'))) is not true
   then raise exception 'PREOPEN_EPOCH_ISSUER_PRIOR_OR_ACTIVE'; end if;
  prior_json:=jsonb_build_object('authorityEpoch',r.authority_epoch::text,'authoritySha256',t.authority_sha256,
    'fencingToken',l.fencing_token::text,'nativeRunId',t.native_run_id::text,'registrationRef',r.registration_ref);
 end if;
 if exists(select from world_v2.preopen_epoch_ticket q where q.world_id=p_world and q.authority_epoch=p_epoch and q.valid_until>now_at)
  then raise exception 'PREOPEN_EPOCH_ISSUER_OUTSTANDING_ATTEMPT'; end if;
 select * into a from world_v2.preopen_epoch_ticket q where q.world_id=p_world and q.authority_epoch=p_epoch order by q.valid_from desc,q.native_run_id desc limit 1;
 if a.world_id is not null then
  attempt_json:=jsonb_build_object('authorityEpoch',a.authority_epoch::text,'authoritySha256',a.authority_sha256,
   'nativeRunId',a.native_run_id::text,'registered',false,'registrationRef',a.registration_ref,'validUntil',world_v2.preopen_epoch_time(a.valid_until));
 end if;
 return jsonb_build_object('authorityEpoch',p_epoch::text,'prior',prior_json,'expiredAttempt',attempt_json,'observedAt',world_v2.preopen_epoch_time(now_at));
end $$;
revoke all on function world_v2.verify_preopen_epoch_issued_permit(text,bigint,text,bigint,text,jsonb) from public;
grant execute on function world_v2.verify_preopen_epoch_issued_permit(text,bigint,text,bigint,text,jsonb) to postgres;
revoke all on function world_v2.review_preopen_epoch_issuer_checkpoint(text,bigint) from public;
grant execute on function world_v2.review_preopen_epoch_issuer_checkpoint(text,bigint) to postgres;
reset role;
revoke create on schema world_v2 from world_v2_preopen_epoch_owner;
