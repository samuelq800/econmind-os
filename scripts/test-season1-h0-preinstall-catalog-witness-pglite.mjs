/** Disposable in-memory PGlite only: never accepts a database URL. */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { isAbsolute } from "node:path";
import { pathToFileURL } from "node:url";
const [localModule, ...extra] = process.argv.slice(2);
assert(localModule && isAbsolute(localModule) && extra.length === 0);
const { PGlite } = await import(pathToFileURL(localModule).href);
const db = new PGlite();
const sql = await readFile(new URL(
   "./fixtures/season1-h0-preinstall-catalog-witness.proposal.sql",
   import.meta.url,
), "utf8");
try {
  await db.exec("grant execute on function pg_catalog.pg_control_system() to public");
  await assert.rejects(
    db.exec(sql),
    /SEASON1_H0_WITNESS_PUBLIC_CONTROL_EXECUTE/u,
  );
  await db.exec("rollback");
  assert.equal((await db.query(
    "select to_regrole('world_v2_stage0_catalog_witness') as witness",
  )).rows[0].witness, null);
  // For this disposable fixture ONLY, model a platform without the public
  // privilege. The reviewed proposal does not revoke the host's global ACL.
  await db.exec("revoke execute on function pg_catalog.pg_control_system() from public");
  await db.exec(sql);
  const { rows } = await db.query(`select r.rolcanlogin,
    not(r.rolsuper or r.rolbypassrls or r.rolcreatedb or r.rolcreaterole or r.rolreplication or r.rolinherit) as narrow,
    pg_catalog.has_function_privilege(r.oid,p.oid,'EXECUTE') as execute,
    not pg_catalog.has_function_privilege(r.oid,p.oid,'EXECUTE WITH GRANT OPTION') as no_delegate,
    not pg_catalog.has_function_privilege(r.oid,'pg_catalog.pg_control_system()','EXECUTE') as no_control,
    not pg_catalog.has_schema_privilege(r.oid,'season1_h0_witness','CREATE') as no_create,
    not exists (select from pg_catalog.aclexplode(p.proacl) a where a.grantee=0) as no_public,
    p.prosecdef and p.provolatile='s' and p.proconfig=array['search_path=pg_catalog, pg_temp'] as pinned
    from pg_catalog.pg_roles r cross join pg_catalog.pg_proc p
    where r.rolname='world_v2_stage0_catalog_witness'
      and p.oid=pg_catalog.to_regprocedure('season1_h0_witness.probe_catalog()')`);
  assert.equal(rows.length, 1);
  assert(Object.values(rows[0]).every(v => v === true), JSON.stringify(rows[0]));
  await assert.rejects(db.query("select season1_h0_witness.probe_catalog()"),
    /SEASON1_H0_WITNESS_CATALOG_UNVERIFIED/u);
  console.log("PASS: broad platform ACL rejected before DDL, review proposal granted narrow ACL, admin session rejected");
} finally {
  await db.close();
}
