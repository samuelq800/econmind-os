/** Candidate only: the pre-install witness has no write credential or SQL input. */
import { createHash, createPublicKey, verify } from "node:crypto";
import { forward490Canonical as canonical } from "./season1-490-forward.mjs";

const role = "world_v2_stage0_catalog_witness";
const ledger =
  "530cc4522fe42567d2308f7b514c62c40baf2c076b5171b68d0073cc0af9ed43";
const domain = "EconMindOS/season1-observer-preinstall-witness/v1\n";
const sha = /^[a-f0-9]{64}$/u;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const fixedKeys = [
  "installTicketId",
  "ledger",
  "manifestSha256",
  "nativeApprovalSha256",
  "runSha256",
  "state",
  "targetSha256",
  "witnessPolicySha256",
];
const digest = (value) => createHash("sha256").update(value).digest("hex");
const fail = () => new Error("SEASON1_H0_WITNESS_CATALOG_UNVERIFIED");
const only = (result) => {
  if (result?.rows?.length !== 1) throw fail();
  return result.rows[0];
};

const verifiedIdentitySql = `select r.oid::text as oid,
  session_user::text as "sessionUser",
  current_user::text as "currentUser",
  pg_catalog.current_database() as db,
  pg_catalog.current_setting('transaction_read_only') = 'on'
    and pg_catalog.current_setting('transaction_isolation') = 'repeatable read'
    and pg_catalog.current_setting('role') = 'none'
    and pg_catalog.current_setting('row_security') = 'on' as "readonly",
  r.rolcanlogin and not (r.rolsuper or r.rolbypassrls or
      r.rolcreaterole or r.rolcreatedb or r.rolreplication or r.rolinherit)
    and not exists (select from pg_catalog.pg_auth_members m where r.oid in (m.member,m.roleid))
    and not pg_catalog.has_database_privilege(r.oid,pg_catalog.current_database(),'CREATE')
    and not pg_catalog.has_schema_privilege(r.oid,'world_v2','CREATE')
    and not pg_catalog.has_function_privilege(r.oid,'pg_catalog.pg_control_system()','EXECUTE')
    as narrow,
  pg_catalog.pg_get_functiondef(p.oid) as definition
from pg_catalog.pg_roles r cross join pg_catalog.pg_proc p
where r.rolname=session_user
  and p.oid=pg_catalog.to_regprocedure('season1_h0_witness.probe_catalog()')
  and p.prosecdef and p.provolatile='s'
  and p.proconfig=array['search_path=pg_catalog, pg_temp']
  and pg_catalog.has_function_privilege(r.oid,p.oid,'EXECUTE')
  and not pg_catalog.has_function_privilege(r.oid,p.oid,'EXECUTE WITH GRANT OPTION')
  and not pg_catalog.has_schema_privilege(r.oid,'season1_h0_witness','CREATE')
  and p.proowner=(select oid from pg_catalog.pg_roles where rolname='postgres')
  and not exists(select from pg_catalog.aclexplode(p.proacl) a
    where a.grantee=0 or a.grantee not in (r.oid,p.proowner))`;
const fixedProbeSql = "select season1_h0_witness.probe_catalog() as snapshot";

export function createSeason1PreinstallCatalogWitness({
  connection,
  enrollment,
  sign,
  now = () => Date.now(),
}) {
  const { login, oid, definitionSha256, witnessPolicySha256, publicKeyPem } = enrollment ?? {};
  if (
    typeof connection?.database?.transaction !== "function" ||
    typeof connection.verifySession !== "function" ||
    typeof sign !== "function" ||
    login !== role || !Number.isInteger(oid) || oid <= 0 || oid > 4294967295 ||
    !sha.test(definitionSha256 ?? "") || !sha.test(witnessPolicySha256 ?? "") ||
    typeof publicKeyPem !== "string"
  )
    throw fail();
  const key = createPublicKey(publicKeyPem);
  if (key.asymmetricKeyType !== "ed25519") throw fail();

  return async function readBefore(expected) {
    if (
      !expected || Object.keys(expected).sort().join(",") !== fixedKeys.join(",") ||
      expected.state !== "CATALOG_PREREQUISITES_ABSENT" || expected.ledger !== ledger ||
      expected.witnessPolicySha256 !== witnessPolicySha256 ||
      !uuid.test(expected.installTicketId ?? "") ||
      ![expected.targetSha256, expected.runSha256, expected.manifestSha256, expected.nativeApprovalSha256]
        .every((value) => sha.test(value ?? ""))
    )
      throw fail();
    const frozen = Object.freeze({ ...expected });
    const observedAt = await connection.database.transaction(async (tx) => {
      await tx.query("set transaction isolation level repeatable read read only");
      if ((await connection.verifySession(tx)) !== undefined) throw fail();
      const row = only(await tx.query(verifiedIdentitySql));
      if (
        row.oid !== String(oid) || row.db !== "postgres" ||
        row.sessionUser !== login || row.currentUser !== login ||
        row.readonly !== true || row.narrow !== true ||
        typeof row.definition !== "string" || digest(row.definition) !== definitionSha256
      )
        throw fail();
      const { snapshot } = only(await tx.query(fixedProbeSql));
      if (
        !snapshot ||
        canonical(snapshot) !== canonical({
          state: frozen.state,
          targetSha256: frozen.targetSha256,
          ledger: frozen.ledger,
        })
      )
        throw fail();
      return new Date(now()).toISOString();
    });
    const body = Object.freeze({ ...frozen, observedAt });
    const bytes = Buffer.from(domain + canonical(body));
    const signature = await sign(Buffer.from(bytes));
    const raw = Buffer.from(typeof signature === "string" ? signature : "", "base64url");
    if (
      raw.length !== 64 || raw.toString("base64url") !== signature ||
      Date.parse(observedAt) > now() || now() - Date.parse(observedAt) >= 60000 ||
      !verify(null, bytes, key, raw)
    )
      throw fail();
    return { body, signature };
  };
}
