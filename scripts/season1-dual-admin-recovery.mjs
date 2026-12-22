/** Exact recovery for the single failed, natively approved run that staged
 * every official byte and then failed on the protected owner-table lock.
 * No production write or privilege change is executed by this module. */
export const RECOVERY = Object.freeze({
  oldRunId: "51048321928",
  failedLeanPredecessorRunId: "51058254179",
  failedLeanPredecessorJobId: "157647820245",
  failedLeanPredecessorCommit: "c2747955811530ea22f53c4bdb5a2c0fb646d2cb",
  failedLeanPredecessorManifest:
    "4fb46ff3748547f3cb2580b3e66978688a8c22690afff6366e7f12b371e44b5a",
  replaySha256:
    "bf881d8b9a0b0be24366148b669ebe08674154a229a1415be5d7b4ae1b7576cc",
  oldJobId: "157614112016",
  oldCommit: "cd83741954ff1388e099f5a42143a26e78bba0d0",
  oldManifest:
    "a82a23aced984b1eb64f739d2fde9a2e511c7233fadd10b420a85bb62723dafc",
  stage: "world_v2.season1_dual_admin_stage_a82a23aced984b1eb64f739d",
  stageOid: "31923",
  target: "f19109e34a8f2683159d903443bc840c739d6b5d2cbd582debb4e16b72100da7",
  beforeProfile:
    "81d282a6a23c59d6b5c8aafe8dc52b743ab8c09584a772403d7c7d201b435c24",
  releaseManifestSha256:
    "175fb405e6c05953dae9859b301db8efa047a179c2660cf005ab5f0a984c05bd",
  seedSha256:
    "fda043f64940ef8429ac98cc04c5f803fa5e93b84475509e43e8311cf06493f4",
  seedChunks: 60,
  jsonlChunks: 2,
  action: "RECOVER_WORLD_SEASON1_DUAL_ADMIN_STAGE",
});
const need = (ok, code) => {
  if (!ok) throw Error("SEASON1_DUAL_ADMIN_" + code);
};
const repoId = 1308370230,
  dispatcher = 134145263,
  reviewer = 258837680,
  environmentId = 29683682828;
const wf = ".github/workflows/release-world-v2-schema.yml";
export function verifyRecoveryHistory(
  { run, approvals, jobs },
  predecessor = false,
) {
  const pin = predecessor
    ? {
        oldRunId: RECOVERY.failedLeanPredecessorRunId,
        oldJobId: RECOVERY.failedLeanPredecessorJobId,
        oldCommit: RECOVERY.failedLeanPredecessorCommit,
        oldManifest: RECOVERY.failedLeanPredecessorManifest,
      }
    : RECOVERY;
  need(
    String(run?.id) === pin.oldRunId &&
      run.status === "completed" &&
      run.conclusion === "failure" &&
      run.run_attempt === 1 &&
      run.repository?.id === repoId &&
      run.head_repository?.id === repoId &&
      run.head_sha === pin.oldCommit &&
      run.head_branch === "main" &&
      run.event === "workflow_dispatch" &&
      run.path === wf &&
      run.actor?.id === dispatcher &&
      run.triggering_actor?.id === dispatcher &&
      run.display_title === "Season 1 490 import " + pin.oldManifest,
    "RECOVERY_OLD_RUN",
  );
  const votes = approvals?.filter((x) =>
    x.environments?.some(
      (e) => e.id === environmentId && e.name === "supabase-production",
    ),
  );
  need(
    votes?.length === 1 &&
      votes[0].state === "approved" &&
      votes[0].user?.id === reviewer,
    "RECOVERY_OLD_APPROVAL",
  );
  const match = jobs?.jobs?.filter((j) => String(j.id) === pin.oldJobId);
  need(
    match?.length === 1 &&
      String(match[0].run_id) === pin.oldRunId &&
      match[0].head_sha === pin.oldCommit &&
      match[0].name === "season1-dual-admin-protected" &&
      match[0].status === "completed" &&
      match[0].conclusion === "failure" &&
      match[0].steps?.some(
        (s) =>
          s.name ===
            "Stage the exact fixed bytes, then execute one atomic H0 and 490 transaction" &&
          s.conclusion === "failure",
      ),
    "RECOVERY_OLD_JOB",
  );
}
/* PostgreSQL 17 actual role evidence: postgres has ADMIN option via a
 * single supabase_admin grant but SET=false and INHERIT=false. No broad
 * object grant or new account. Create a separate self-granted SET edge
 * inside the final transaction, hold locks, and revoke exactly that edge
 * before evaluating the original catalog profile. A rollback also removes it.
 * PostgreSQL retains transaction locks after RESET ROLE and REVOKE.
 */
const roleGuard = `do $recovery_role$ begin
 if session_user<>'postgres' or current_user<>session_user or current_setting('role')<>'none'
 or pg_has_role(session_user,'world_v2_admission_owner','SET') or pg_has_role(session_user,'world_v2_admission_owner','USAGE')
 or not exists(select from pg_roles where rolname='world_v2_admission_owner' and not rolcanlogin and not rolsuper and not rolcreaterole and not rolbypassrls and has_schema_privilege(oid,'world_v2','USAGE'))
 or (select count(*) from pg_auth_members where roleid='world_v2_admission_owner'::regrole)<>1
 or not exists(select from pg_auth_members where roleid='world_v2_admission_owner'::regrole and member='postgres'::regrole and grantor='supabase_admin'::regrole and admin_option and not inherit_option and not set_option)
 or (select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='world_v2' and c.relname in ('runtime_admission_publication_permit','runtime_admission_publication_revocation','world_command_execution_registration','world_command_execution_revocation') and c.relowner='world_v2_admission_owner'::regrole and c.relkind='r' and not c.relhassubclass and not c.relispartition)<>4
 then raise exception 'SEASON1_DUAL_ADMIN_RECOVERY_ROLE_BASELINE'; end if;
end $recovery_role$;`;
export const recoveryLockSql = `lock table world_v2.schema_release, world_v2.runtime_opening_admission, world_v2.runtime_read_seat in access exclusive mode;
${roleGuard}
grant world_v2_admission_owner to postgres with admin false, inherit false, set true granted by postgres;
do $recovery_temporary$ begin
 if (select count(*) from pg_auth_members where roleid='world_v2_admission_owner'::regrole)<>2
 or not exists(select from pg_auth_members where roleid='world_v2_admission_owner'::regrole and member='postgres'::regrole and grantor='postgres'::regrole and not admin_option and not inherit_option and set_option)
 or not exists(select from pg_auth_members where roleid='world_v2_admission_owner'::regrole and member='postgres'::regrole and grantor='supabase_admin'::regrole and admin_option and not inherit_option and not set_option)
 or pg_has_role(session_user,'world_v2_admission_owner','SET') is distinct from true or pg_has_role(session_user,'world_v2_admission_owner','USAGE') then raise exception 'SEASON1_DUAL_ADMIN_RECOVERY_TEMP_ROLE'; end if;
end $recovery_temporary$;
set local role world_v2_admission_owner;
lock table world_v2.runtime_admission_publication_permit, world_v2.runtime_admission_publication_revocation, world_v2.world_command_execution_registration, world_v2.world_command_execution_revocation in access exclusive mode;
reset role;
revoke world_v2_admission_owner from postgres granted by postgres;
${roleGuard}
lock table world_v2.world_writer_lease, world_v2.command_submission, world_v2.authoritative_event, world_v2.current_commit_authorization, world_v2.financial_posting_batch, world_v2.world_head, world_v2.opening_seed in access exclusive mode;`;
/* Bind actual stage identity and private fixture shape. Existing PK and
 * per-row digests are also checked explicitly by the consuming transaction. */
export const recoveryStageGuardSql = `do $recovery_stage$ begin
 if not exists(select from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.oid=${RECOVERY.stageOid}::oid and n.nspname='world_v2' and c.relname='season1_dual_admin_stage_a82a23aced984b1eb64f739d' and c.relkind='r' and c.relpersistence='p' and c.relowner='postgres'::regrole and c.relrowsecurity and c.relforcerowsecurity and not c.relhassubclass and not c.relispartition)
 or exists(select from pg_class c cross join lateral aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) a where c.oid='${RECOVERY.stage}'::regclass and a.grantee<>c.relowner)
 or (select jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull) order by a.attnum) from pg_attribute a where a.attrelid='${RECOVERY.stage}'::regclass and a.attnum>0 and not a.attisdropped) is distinct from '[["manifest_sha256","text",true],["kind","text",true],["ordinal","integer",true],["content","bytea",true],["chunk_sha256","text",true]]'::jsonb
 or (select count(*) from pg_constraint where conrelid='${RECOVERY.stage}'::regclass and convalidated)<>6
 or not exists(select from pg_constraint where conrelid='${RECOVERY.stage}'::regclass and contype='p' and convalidated and pg_get_constraintdef(oid)='PRIMARY KEY (kind, ordinal)')
 or exists(select from pg_trigger where tgrelid='${RECOVERY.stage}'::regclass and not tgisinternal)
 then raise exception 'SEASON1_DUAL_ADMIN_RECOVERY_STAGE_IDENTITY'; end if;
end $recovery_stage$;`;
export function safeManagementDiagnostic(body) {
  // Only known SQLSTATE tokens and our fixed guard name, never raw text/SQL.
  const text = typeof body === "string" ? body : JSON.stringify(body ?? null);
  let state = null;
  try {
    const parsed = JSON.parse(text);
    for (const k of ["sqlstate", "sql_state", "code"])
      if (typeof parsed?.[k] === "string" && /^[0-9A-Z]{5}$/.test(parsed[k])) {
        state = parsed[k];
        break;
      }
  } catch {}
  state ??=
    text
      .match(/(?:SQLSTATE\s*[=:]?\s*|ERROR:\s*)([0-9A-Z]{5})\b/i)?.[1]
      ?.toUpperCase() ?? null;
  const candidate = text.match(/\bSEASON1_DUAL_ADMIN_[A-Z0-9_]{1,80}\b/)?.[0];
  const guard = [
    "RECOVERY_ROLE_BASELINE",
    "RECOVERY_TEMP_ROLE",
    "RECOVERY_STAGE_IDENTITY",
    "STAGE_BASELINE",
    "STAGE_INCOMPLETE",
    "STAGE_DIGEST",
    "EXPIRED",
    "ATOMIC_CHECK",
    "SOURCE_ACL",
    "STAGE_SCOPE",
    "STAGE_CONFLICT",
    "STAGE_ACL",
  ]
    .map((x) => "SEASON1_DUAL_ADMIN_" + x)
    .includes(candidate)
    ? candidate
    : null;
  const category = /permission denied/i.test(text)
    ? "PERMISSION_DENIED"
    : /statement timeout|canceling statement/i.test(text)
      ? "TIMEOUT"
      : /out of memory|invalid memory alloc/i.test(text)
        ? "MEMORY"
        : /syntax error/i.test(text)
          ? "SYNTAX"
          : null;
  return { sqlState: state, guard, category };
}
