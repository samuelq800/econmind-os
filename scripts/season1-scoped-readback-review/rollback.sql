-- Candidate rollback. Execute only after matching the installed artifact and target.
-- Keep the independently enrolled audit login, existing policies and all data.
begin;
drop function world_v2_season1_audit.read_seed_snapshot(text, text, text, text);
drop schema world_v2_season1_audit;
drop policy season1_selected_seed_audit on world_v2.opening_seed;
drop policy season1_selected_seed_audit on world_v2.world_command_execution_registration;
revoke select (world_id, world_version, event_sequence) on world_v2.world_head
  from world_v2_season1_audit_owner;
revoke select (world_id, seed_id, seed_fingerprint, opening_world_version) on world_v2.opening_seed
  from world_v2_season1_audit_owner;
revoke select (world_id) on world_v2.world_command_execution_registration, world_v2.world_writer_lease
  from world_v2_season1_audit_owner;
revoke select (world_id, active) on world_v2.current_commit_authorization
  from world_v2_season1_audit_owner;
revoke usage on schema world_v2 from world_v2_season1_audit_owner;
drop role world_v2_season1_audit_owner;
commit;
