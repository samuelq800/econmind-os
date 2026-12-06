import { execFileSync } from "node:child_process";
import { open, readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  digest,
  releaseReviewerId,
  verifyScopedManifest,
} from "./season1-scoped-readback-manifest.mjs";
import {
  prepareScopedReadbackReview,
  releaseBinding,
  renderScopedReadbackTransition,
  requireScopedReadbackEvidence,
} from "./review-world-v2-season1-scoped-readback.mjs";
import {
  prepareStagedReadback,
  renderStagedReadback,
} from "./season1-scoped-readback-staged.mjs";

const image =
  "postgres@sha256:97fb53376be3e4fb1a8a61421daa69dcc3bf2fa39bda3259f5245f9a455af1a9";
const imageId =
  "sha256:27aa017e1766f3ab3af3701c15f045b222603c679d06876caadc9d24f6093ade";
const fixtureLabel = "econmind.season1-isolated-installer";
const fixtureAuth =
  "POSTGRES_INITDB_ARGS=--auth-host=scram-sha-256 --auth-local=scram-sha-256";
const sha = /^[a-f0-9]{64}$/u;
const quote = (value) => "'" + value.replaceAll("'", "''") + "'";
const fail = (code) => {
  throw new Error(code);
};

function requireFixtureApproval(ticket, manifest) {
  const manifestSha256 = verifyScopedManifest(manifest, ticket, {
    allowStaged: true,
  });
  if (
    ticket.scope !== "DISPOSABLE_POSTGRES_ONLY" ||
    ticket.approved !== true ||
    ticket.attempt !== 1 ||
    ticket.reviewerId !== releaseReviewerId ||
    !Number.isSafeInteger(ticket.dispatcherId) ||
    ticket.dispatcherId <= 0 ||
    ticket.dispatcherId === ticket.reviewerId ||
    typeof ticket.containerId !== "string" ||
    !sha.test(ticket.containerId) ||
    manifest.targetBindingRef !== "docker-" + ticket.containerId ||
    manifest.installerBindingRef !== "installer-" + manifest.installerLogin ||
    manifest.auditBindingRef !== "audit-" + manifest.auditLogin
  )
    fail("SCOPED_FIXTURE_APPROVAL_OR_TARGET_UNVERIFIED");
  return manifestSha256;
}

function sessionGuard(role, readOnly, kind, maintenanceOwner) {
  const limited =
    kind === "audit"
      ? `and not (rolcreaterole or rolinherit)
      and not exists (select from pg_catalog.pg_auth_members where enrolled.oid in (member, roleid))`
      : kind === "staged-installer"
        ? "and not rolcreaterole and not pg_catalog.has_database_privilege(session_user,current_database(),'CREATE')"
        : "";
  const window =
    kind === "staged-installer" && !readOnly
      ? `and (select array_agg(jsonb_build_array(m.roleid, m.admin_option, m.inherit_option, m.set_option))
      from pg_catalog.pg_auth_members m where enrolled.oid in (m.member,m.roleid))
      is not distinct from array[jsonb_build_array(
        (select oid from pg_catalog.pg_roles where rolname=${quote(maintenanceOwner)}),
        false,true,false)]`
      : "";
  return `do $identity$
begin
  if session_user <> ${quote(role)} or current_user <> ${quote(role)}
    or current_setting('role') <> 'none' or current_database() <> 'postgres'
    or pg_catalog.pg_is_in_recovery()
    or current_setting('transaction_read_only') <> '${readOnly ? "on" : "off"}'
    or not exists (select from pg_catalog.pg_roles as enrolled where rolname = session_user
      and rolcanlogin and not (rolsuper or rolbypassrls or rolcreatedb or rolreplication)
      ${limited} ${window})
  then raise exception 'SCOPED_DATABASE_SESSION_NOT_BOUND' using errcode = '42501';
  end if;
end $identity$;`;
}

function readOnlySql(role, select, kind) {
  return `begin isolation level repeatable read read only;
set local search_path = pg_catalog;
set local statement_timeout = '15s';
${sessionGuard(role, true, kind)}
${select};
rollback;`;
}

function jsonRow(output) {
  try {
    return JSON.parse(output);
  } catch {
    fail("SCOPED_READBACK_UNKNOWN_HOLD");
  }
}

async function reserveAttempt(directory, containerId, operation, evidence) {
  const name = `scoped-readback-${containerId}-${operation}.attempt`;
  let file;
  try {
    file = await open(path.join(directory, name), "wx", 0o600);
  } catch (error) {
    if (error?.code === "EEXIST") fail("SCOPED_ATTEMPT_ALREADY_RESERVED_HOLD");
    fail("SCOPED_ATTEMPT_JOURNAL_UNAVAILABLE");
  }
  try {
    await file.writeFile(JSON.stringify(evidence) + "\n");
    await file.sync();
  } finally {
    await file.close();
  }
}

export async function runIsolatedScopedRelease({
  stage,
  manifest,
  ticket,
  journalDirectory,
  query,
}) {
  const manifestSha256 = requireFixtureApproval(ticket, manifest);
  const rollback = manifest.operation === "rollback";
  const staged = Boolean(manifest.stagedPlanSha256);
  const inactive = staged ? "PREPARED_EXACT" : "UNINSTALLED";
  const expected = rollback ? inactive : "INSTALLED_EXACT";
  const installerKind = staged ? "staged-installer" : undefined;
  const receipt = {
    scope: "DISPOSABLE_POSTGRES_ONLY",
    stage,
    operation: manifest.operation,
    manifestSha256,
  };

  if (stage === "reconcile") {
    const plan = staged
      ? await prepareStagedReadback(manifest.stagedSchemaOwner)
      : await prepareScopedReadbackReview(releaseBinding);
    const { state, baselineSha256 } =
      jsonRow(
        await query(
          "installer",
          readOnlySql(manifest.installerLogin, plan.catalog, installerKind),
        ),
      ) ?? {};
    if (
      baselineSha256 !== manifest.baselineSha256 ||
      !["UNINSTALLED", inactive, "INSTALLED_EXACT"].includes(state)
    )
      fail("SCOPED_CATALOG_UNKNOWN_HOLD");
    return { ...receipt, state, matchesDesiredCatalog: state === expected };
  }

  if (stage === "readback") {
    const select = rollback
      ? staged
        ? `select to_jsonb(not exists (
          select 1 from pg_catalog.pg_namespace n
          where n.nspname='world_v2_season1_audit'
            and pg_catalog.has_schema_privilege(session_user,n.oid,'USAGE')))`
        : "select to_jsonb(pg_catalog.to_regnamespace('world_v2_season1_audit') is null)"
      : `select world_v2_season1_audit.read_seed_snapshot(
          ${[manifest.projectRef, manifest.world, manifest.seed, manifest.seedFingerprint].map(quote).join(",")})`;
    const row = jsonRow(
      await query("audit", readOnlySql(manifest.auditLogin, select, "audit")),
    );
    if (rollback) {
      if (row !== true) fail("SCOPED_ROLLBACK_INTERFACE_STILL_PRESENT_HOLD");
      return {
        ...receipt,
        state: staged
          ? "SCOPED_INTERFACE_INACCESSIBLE"
          : "SCOPED_INTERFACE_ABSENT",
      };
    }
    const snapshot = requireScopedReadbackEvidence([{ snapshot: row }]);
    if (snapshot.head === "ADVANCED" || snapshot.seed === "CONFLICT")
      fail("SCOPED_WORLD_STATE_CONFLICT_HOLD");
    return { ...receipt, state: "SCOPED_DATABASE_OBSERVED", snapshot };
  }

  if (stage !== "render" && stage !== "apply")
    fail("SCOPED_RELEASE_STAGE_REQUIRED");
  const sql = staged
    ? await renderStagedReadback({
        owner: manifest.stagedSchemaOwner,
        operation: manifest.operation,
        baselineSha256: manifest.baselineSha256,
      })
    : await renderScopedReadbackTransition({
        binding: releaseBinding,
        operation: rollback ? "rollback" : "forward",
        baselineSha256: manifest.baselineSha256,
      });
  const renderedSha256 = digest(sql);
  if (stage === "render")
    return { ...receipt, state: "RENDERED", renderedSha256 };

  if (!sql.startsWith("begin;\n") || !sql.endsWith("\ncommit;\n"))
    fail("SCOPED_RENDERED_TRANSACTION_INVALID");
  const ack = "SCOPED_COMMIT_ACK " + manifestSha256;
  const stillAuthorized = `do $expiry$
begin
  if pg_catalog.clock_timestamp() >= ${quote(manifest.expiresAt)}::timestamptz
  then raise exception 'SCOPED_RELEASE_APPROVAL_EXPIRED'; end if;
end $expiry$;\n`;
  const guarded =
    "begin;\n" +
    sessionGuard(
      manifest.installerLogin,
      false,
      installerKind,
      manifest.stagedSchemaOwner,
    ) +
    "\n" +
    stillAuthorized +
    sql.slice("begin;\n".length, -"commit;\n".length) +
    stillAuthorized +
    `commit;\nselect ${quote(ack)};\n`;
  const transactionSha256 = digest(guarded);
  await reserveAttempt(
    journalDirectory,
    ticket.containerId,
    manifest.operation,
    {
      manifestSha256,
      transactionSha256,
    },
  );
  let output;
  try {
    output = await query("installer", guarded);
  } catch {
    fail("SCOPED_TRANSITION_OUTCOME_UNKNOWN_HOLD_RECONCILE");
  }
  if (output !== ack) fail("SCOPED_TRANSITION_OUTCOME_UNKNOWN_HOLD_RECONCILE");
  return {
    ...receipt,
    state: "COMMIT_ACKNOWLEDGED",
    renderedSha256,
    transactionSha256,
  };
}

function dockerQuery(ticket, manifest, env) {
  const cleanEnv = { PATH: env.PATH };
  const docker = (args, options = {}) =>
    execFileSync("docker", args, {
      env: cleanEnv,
      encoding: "utf8",
      stdio: ["pipe", "pipe", "pipe"],
      timeout: 60_000,
      maxBuffer: 100_000,
      ...options,
    }).trim();

  return async (identity, sql) => {
    const installerPassword = env.SCOPED_FIXTURE_INSTALLER_PASSWORD;
    const auditPassword = env.SCOPED_FIXTURE_AUDIT_PASSWORD;
    if (
      !installerPassword ||
      !auditPassword ||
      installerPassword === auditPassword
    )
      fail("SCOPED_DISTINCT_FIXTURE_CREDENTIALS_REQUIRED");
    const [container] = JSON.parse(
      docker(["inspect", "--type", "container", ticket.containerId]),
    );
    if (
      container?.Id !== ticket.containerId ||
      container.Image !== imageId ||
      container.Config.Image !== image ||
      !container.Config.Env.includes(fixtureAuth) ||
      container.Config.Labels?.[fixtureLabel] !== "true" ||
      container.State.Running !== true ||
      container.HostConfig.NetworkMode !== "none" ||
      container.HostConfig.AutoRemove !== true ||
      container.HostConfig.Privileged ||
      container.HostConfig.Binds?.length ||
      container.HostConfig.Mounts?.length ||
      Object.keys(container.HostConfig.PortBindings ?? {}).length ||
      !container.Mounts.every(
        (mount) =>
          mount.Type === "volume" &&
          mount.Destination === "/var/lib/postgresql/data",
      )
    )
      fail("SCOPED_DISPOSABLE_CONTAINER_UNVERIFIED");
    const installer = identity === "installer";
    return docker(
      [
        "exec",
        "-i",
        "-e",
        "PGPASSWORD",
        ticket.containerId,
        "psql",
        "-X",
        "-qAt",
        "-w",
        "-v",
        "ON_ERROR_STOP=1",
        "-h",
        "127.0.0.1",
        "-d",
        "postgres",
        "-U",
        installer ? manifest.installerLogin : manifest.auditLogin,
      ],
      {
        input: sql,
        env: {
          ...cleanEnv,
          PGPASSWORD: installer ? installerPassword : auditPassword,
        },
      },
    );
  };
}

async function main() {
  const [, , mode, stage, manifestPath, ticketPath] = process.argv;
  if (mode !== "--isolated" || process.argv.length !== 6)
    fail("SCOPED_PRODUCTION_TRANSPORT_DISABLED");
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  const ticket = JSON.parse(await readFile(ticketPath, "utf8"));
  const result = await runIsolatedScopedRelease({
    stage,
    manifest,
    ticket,
    journalDirectory: path.dirname(path.resolve(ticketPath)),
    query: dockerQuery(ticket, manifest, process.env),
  });
  process.stdout.write(JSON.stringify(result) + "\n");
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  main().catch((error) => {
    process.stderr.write(
      (/^[A-Z][A-Z0-9_]+$/u.test(error?.message)
        ? error.message
        : "SCOPED_ISOLATED_OPERATION_HELD") + "\n",
    );
    process.exitCode = 1;
  });
}
