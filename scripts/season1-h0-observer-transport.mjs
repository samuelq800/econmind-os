/** The observer can execute one fixed read-only statement against a verified session. */
import { createHash } from "node:crypto";
import {
  season1TlsOptions,
  validateSeason1Transport,
} from "./season1-490-transport.mjs";
import { season1SimulationSource } from "./world-v2-season1-490-install-review.mjs";

export const h0ObserverLogin = "world_v2_season1_h0_observer";
const keys = [
  "bindingSha256",
  "catalogSha256",
  "eventSequence",
  "exactRuntimeAcl",
  "readOnly",
  "readerOid",
  "rolesScoped",
  "simulationRows",
  "state",
  "targetSha256",
  "ticketRows",
  "ticketState",
  "worldInitialized",
  "worldVersion",
  "writerOid",
];
const sha = /^[a-f0-9]{64}$/u;
const fail = () => {
  throw new Error("SEASON1_H0_OBSERVER_UNVERIFIED");
};

// Fetch the exact two stored definitions independently of their reported catalog.
export async function fingerprintH0ObserverRoutines(tx) {
  const { rows } =
    await tx.query(`select pg_catalog.pg_get_functiondef(p.oid) as definition
    from pg_catalog.pg_proc p
    where p.oid in (
      pg_catalog.to_regprocedure('world_v2.observe_season1_h0_enrollment()'),
      pg_catalog.to_regprocedure('world_v2.h0_observer_target_and_ticket()')
    ) and p.prosecdef and p.provolatile = 's'
      and p.proconfig = array['search_path=pg_catalog, pg_temp']
    order by p.proname`);
  if (
    rows.length !== 2 ||
    rows.some((row) => typeof row.definition !== "string")
  )
    fail();
  return createHash("sha256")
    .update(JSON.stringify(rows.map((row) => row.definition)))
    .digest("hex");
}

export function h0ObserverConnectionOptions(registration) {
  const observer = registration?.observer;
  const pair = registration?.enrollment;
  if (
    !observer ||
    !sha.test(observer.routineDefinitionsSha256 ?? "") ||
    !sha.test(observer.prerequisiteManifestSha256 ?? "") ||
    observer.name !== h0ObserverLogin ||
    !Number.isSafeInteger(observer.oid) ||
    observer.oid <= 0 ||
    observer.oid > 4294967295 ||
    !pair ||
    [pair.registrar.oid, pair.writer.oid, pair.reader.oid].includes(
      observer.oid,
    )
  )
    fail();
  const transport = validateSeason1Transport(
    observer.transport,
    season1SimulationSource,
  );
  season1TlsOptions(transport, observer.supabaseRootCaPem);
  return { transport, user: observer.name, rootCa: observer.supabaseRootCaPem };
}

export function createH0Observer(connection, registration) {
  return {
    async read() {
      try {
        return await connection.database.transaction(async (tx) => {
          await tx.query(
            "set transaction isolation level repeatable read read only",
          );
          await connection.verifySession(tx);
          const { rows: identities } = await tx.query(
            "select oid::text as oid from pg_catalog.pg_roles where rolname = session_user",
          );
          if (
            identities.length !== 1 ||
            identities[0].oid !== String(registration.observer.oid)
          )
            fail();
          if (
            (await fingerprintH0ObserverRoutines(tx)) !==
            registration.observer.routineDefinitionsSha256
          )
            fail();
          const { rows } = await tx.query(
            "select world_v2.observe_season1_h0_enrollment() as observation",
          );
          const view = rows[0]?.observation;
          if (
            rows.length !== 1 ||
            !view ||
            Object.keys(view).length !== keys.length ||
            !keys.every((key) => Object.hasOwn(view, key)) ||
            view.bindingSha256 !== registration.observerBindingSha256 ||
            view.targetSha256 !== registration.enrollment.targetSha256 ||
            !sha.test(view.catalogSha256 ?? "") ||
            view.readOnly !== true ||
            view.rolesScoped !== true ||
            view.writerOid !== registration.enrollment.writer.oid ||
            view.readerOid !== registration.enrollment.reader.oid ||
            view.worldInitialized !== false ||
            view.worldVersion !== null ||
            view.eventSequence !== null ||
            view.simulationRows !== 0
          )
            fail();
          if (
            view.state === "ABSENT" &&
            view.ticketState === "ABSENT" &&
            view.ticketRows === null &&
            view.exactRuntimeAcl === false &&
            view.catalogSha256 === registration.beforeCatalogSha256
          )
            return { ...view, ticketRows: 0 };
          if (
            view.state === "INSTALLED" &&
            view.ticketState === "EMPTY" &&
            view.ticketRows === 0 &&
            view.exactRuntimeAcl === true &&
            view.catalogSha256 === registration.afterCatalogSha256
          )
            return view;
          fail();
        });
      } catch {
        fail();
      }
    },
    close: () => connection.close(),
  };
}
