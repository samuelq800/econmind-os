import { readFile } from "node:fs/promises";
import {
  digest,
  releaseEnvironmentId,
  releaseRepository,
  releaseReviewerId,
} from "./season1-scoped-readback-manifest.mjs";
import { releaseBinding } from "./review-world-v2-season1-scoped-readback.mjs";
import {
  directPlanSha256,
  renderStagedReadback,
} from "./season1-scoped-readback-staged.mjs";

// An isolated contract for a trusted migration service, with no transport.
export const directManager = "fixture_scoped_migration";
export const directIssuer = "fixture_scoped_release_issuer";
const definer = "world_v2_season1_audit_owner";
const publisher = "fixture_scoped_installer";
const approvalTable = "world_v2_season1_control.approvals";
const receipts = "world_v2_season1_control.receipts";
const controlSha256 =
  "8b3d1acf18f72d55cf514846d33a023c55fa36151b41606ce4ff8f28736a416b";
const prefix = "begin;\nset local search_path = pg_catalog;\n";
const worldLockEnd = "  in share row exclusive mode;\n";
const suffix = "\ncommit;\n";
const quote = (value) => "'" + value.replaceAll("'", "''") + "'";

function directApproval({
  operation,
  requestId,
  commit,
  clusterId,
  baselineSha256,
  expiresAt,
}) {
  if (
    !["install", "rollback"].includes(operation) ||
    typeof requestId !== "string" ||
    !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(requestId) ||
    typeof commit !== "string" ||
    !/^[a-f0-9]{40}$/u.test(commit) ||
    typeof clusterId !== "string" ||
    !/^\d{1,20}$/u.test(clusterId) ||
    typeof baselineSha256 !== "string" ||
    !/^[a-f0-9]{64}$/u.test(baselineSha256) ||
    typeof expiresAt !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u.test(expiresAt) ||
    !Number.isFinite(Date.parse(expiresAt)) ||
    new Date(expiresAt).toISOString() !== expiresAt
  )
    throw new Error("SCOPED_DIRECT_MANIFEST_INVALID");
  return {
    ...releaseBinding,
    scope: "DISPOSABLE_TRUSTED_MIGRATION_ONLY",
    repository: releaseRepository,
    ref: "refs/heads/main",
    environmentId: releaseEnvironmentId,
    reviewerId: releaseReviewerId,
    managerLogin: directManager,
    issuerLogin: directIssuer,
    externalPublisher: publisher,
    directPlanSha256,
    controlSha256,
    operation,
    requestId,
    commit,
    clusterId,
    baselineSha256,
    expiresAt,
  };
}

export async function directControlSql() {
  const sql = await readFile(
    new URL(
      "./season1-scoped-readback-review/direct-control.sql",
      import.meta.url,
    ),
  );
  if (digest(sql) !== controlSha256)
    throw new Error("SCOPED_DIRECT_CONTROL_CHANGED");
  return sql.toString("utf8");
}

export async function renderDirectMigration(request) {
  const manifest = directApproval(request);
  const binding = JSON.stringify(manifest);
  const manifestSha256 = digest(binding);
  const control = (await directControlSql()).split("$commit_guard$");
  if (control.length !== 3)
    throw new Error("SCOPED_DIRECT_COMMIT_BODY_MISSING");
  const commitBodySha256 = digest(control[1]);
  const staged = await renderStagedReadback({
    owner: directManager,
    operation: manifest.operation,
    baselineSha256: manifest.baselineSha256,
    direct: true,
  });
  const lock = staged.indexOf(worldLockEnd);
  if (!staged.startsWith(prefix) || !staged.endsWith(suffix) || lock < 0)
    throw new Error("SCOPED_DIRECT_TRANSITION_SHAPE_CHANGED");
  const afterLock = lock + worldLockEnd.length;
  const verifyIdentity = `do $direct_identity$
begin
  if current_user <> '${directManager}' or session_user <> '${directManager}'
    or current_setting('role') <> 'none'
    or current_database() <> '${releaseBinding.database}'
    or pg_is_in_recovery()
    or (select system_identifier::text from pg_control_system()) <> ${quote(manifest.clusterId)}
    or exists (
      select from pg_auth_members m join pg_roles r on r.oid in (m.member,m.roleid)
      where r.rolname in ('${directManager}','${directIssuer}','${publisher}','${releaseBinding.auditLogin}','${definer}')
    )
    or has_database_privilege('${publisher}',current_database(),'CREATE')
    or has_schema_privilege('${publisher}','world_v2','CREATE')
    or exists (
      select from pg_class c join pg_namespace n on n.oid=c.relnamespace
      where n.nspname='world_v2' and c.relkind in ('r','p','v','m','f')
        and (has_table_privilege('${publisher}',c.oid,'INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER,MAINTAIN')
          or has_any_column_privilege('${publisher}',c.oid,'INSERT,UPDATE'))
    )
  then raise exception 'SCOPED_DIRECT_IDENTITY_OR_TARGET_UNVERIFIED' using errcode='42501';
  end if;
  if not exists (
    select from pg_trigger t join pg_class c on c.oid=t.tgrelid
      join pg_namespace n on n.oid=c.relnamespace
      join pg_proc p on p.oid=t.tgfoid
      join pg_roles issuer on issuer.oid=c.relowner
    where n.nspname='world_v2_season1_control' and c.relname='receipts'
      and issuer.rolname='${directIssuer}' and p.proowner=issuer.oid
      and p.pronamespace=n.oid and p.proname='check_receipt_deadline'
      and p.proconfig=array['search_path=pg_catalog'] and not p.prosecdef
      and t.tgname='enforce_receipt_deadline' and t.tgtype=5 and t.tgenabled='O'
      and t.tgdeferrable and t.tginitdeferred and not t.tgisinternal
      and encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')='${commitBodySha256}'
  ) then raise exception 'SCOPED_DIRECT_COMMIT_GATE_UNVERIFIED' using errcode='42501';
  end if;
end $direct_identity$;`;
  const sql = `${prefix}set local idle_in_transaction_session_timeout = '15s';
${verifyIdentity}
${staged.slice(prefix.length, afterLock)}lock table ${approvalTable} in share mode;
do $direct_approval$
begin
  if not exists (
    select from ${approvalTable}
    where manifest_sha256='${manifestSha256}'
      and issued_by='${directIssuer}' and not revoked
      and binding=${quote(binding)}::jsonb
  ) then raise exception 'SCOPED_DIRECT_APPROVAL_NOT_BOUND' using errcode='42501';
  end if;
  if clock_timestamp() >= ${quote(manifest.expiresAt)}::timestamptz
  then raise exception 'SCOPED_DIRECT_APPROVAL_EXPIRED' using errcode='42501';
  end if;
end $direct_approval$;
${staged.slice(afterLock, -suffix.length)}
${verifyIdentity}
set constraints world_v2_season1_control.enforce_receipt_deadline deferred;
insert into ${receipts}(manifest_sha256) values ('${manifestSha256}');
commit;
select 'SCOPED_DIRECT_COMMIT_ACK ${manifestSha256}';
`;
  return { manifest, manifestSha256, sql };
}
