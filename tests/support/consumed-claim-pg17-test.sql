begin isolation level read committed read only;
do $$ begin
 if current_user <> 'postgres' or session_user <> 'postgres' or current_setting('transaction_read_only')<>'on' then raise exception 'fixture role'; end if;
 if has_table_privilege('postgres','world_v2.preopen_epoch_registration','select') or has_table_privilege('postgres','world_v2.preopen_epoch_lease_fact','select') or has_table_privilege('postgres','world_v2.preopen_epoch_revocation','select') then raise exception 'raw ACL incorrect';end if;
 begin perform 1 from world_v2.preopen_epoch_registration;raise exception 'raw unexpectedly visible';exception when insufficient_privilege then null;end;
 begin perform 1 from world_v2.preopen_epoch_lease_fact;raise exception 'raw unexpectedly visible';exception when insufficient_privilege then null;end;
 begin perform 1 from world_v2.preopen_epoch_revocation;raise exception 'raw unexpectedly visible';exception when insufficient_privilege then null;end;
 if not world_v2.verify_preopen_epoch_issued_permit('WORLD_POSTWAR_GCU_OPENING_20261029_V1',1,'OLD_FIXTURE',12,repeat('a',64),null::jsonb) then raise exception 'original null permit verifier'; end if;
 if not (not exists(select from world_v2.preopen_epoch_ticket where native_run_id=13)) then raise exception 'failed run absent';end if;
 end $$;
rollback;
begin isolation level read committed;
select world_v2.review_preopen_epoch_issuer_checkpoint('WORLD_POSTWAR_GCU_OPENING_20261029_V1',1) is not null as checkpoint;
lock table world_v2.preopen_epoch_ticket in share row exclusive mode;
do $$ begin if not (not exists(select from world_v2.preopen_epoch_ticket where native_run_id=13)) then raise exception 'locked predicate'; end if; end $$;
insert into world_v2.preopen_epoch_ticket select world_id,'FAILED_FIXTURE',holder_id,batch_id,admission_ref,capacity_binding_sha256,target_sha256,release_sha256,witness_sha256,instance_sha256,login_oid,session_pid,server_start,backend_start,revision,ttl_ms,valid_from,valid_until,authority_epoch,13,repeat('b',64),authority_until from world_v2.preopen_epoch_ticket where native_run_id=12;
do $$ begin if (not exists(select from world_v2.preopen_epoch_ticket where native_run_id=13)) then raise exception 'nonzero failed-run improperly accepted';end if;end $$;
rollback;
select 'NATIVE_PG17_ACL_OWNER_VERIFIER_AND_LOCKED_PREDICATE_PASS' as outcome;