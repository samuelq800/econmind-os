/** Database routes must be reviewed and signed before credentials are used. */
import { randomUUID, X509Certificate } from "node:crypto";

const supabaseRootFingerprint =
  "807025ad50d4ed219d2c9c7d299c004f824eb00cf7f65afef607d07b72e6cafa";
const sessionHost =
  /^aws-[0-9]+-[a-z0-9]+(?:-[a-z0-9]+)+\.pooler\.supabase\.com$/u;
const login = /^[a-z][a-z0-9_]{0,62}$/u;
const prohibitedLogin = new Set([
  "postgres",
  "supabase_admin",
  "supabase_auth_admin",
  "service_role",
  "anon",
  "authenticated",
  "public",
  "world_v2_api_reader",
  "world_v2_api_login",
  "world_v2_admission_owner",
  "world_v2_admission_release",
  "world_v2_season1_490_owner",
  "world_v2_season1_490_release",
  "world_v2_season1_490_bootstrap",
]);

export function validateSeason1Transport(route, fixed) {
  if (
    !route ||
    Object.keys(route).length !== 5 ||
    route.projectRef !== fixed.projectRef ||
    route.database !== fixed.database ||
    route.port !== "5432" ||
    typeof route.host !== "string" ||
    !(
      (route.mode === "direct" && route.host === fixed.tlsHost) ||
      (route.mode === "supavisor-session" && sessionHost.test(route.host))
    )
  )
    throw Error("SEASON1_DATABASE_TRANSPORT_UNVERIFIED");
  const { mode, host, port, projectRef, database } = route;
  return Object.freeze({ mode, host, port, projectRef, database });
}

const verifySession = `select
  session_user::text = $1 and current_user::text = $1
  and pg_catalog.current_setting('role') = 'none'
  and pg_catalog.current_database() = $2
  and pg_catalog.current_setting('econmind.season1_transport_nonce', true) = $3
  and pg_catalog.pg_backend_pid() = $4
  and exists (
    select 1 from pg_catalog.pg_stat_ssl
    where pid = pg_catalog.pg_backend_pid() and ssl
  )
  and pg_catalog.current_setting('lock_timeout') = '10s'
  and pg_catalog.current_setting('statement_timeout') = '1min'
  and exists (
    select 1 from pg_catalog.pg_roles r where r.rolname = session_user
      and r.rolcanlogin and not (
        r.rolsuper or r.rolbypassrls or r.rolcreaterole or r.rolcreatedb or r.rolreplication
      )
  ) as matched`;

export async function verifySeason1BoundSession(
  client,
  { user, database, nonce, pid },
) {
  const { rows } = await client.query(verifySession, [
    user,
    database,
    nonce,
    pid,
  ]);
  if (rows.length !== 1 || rows[0]?.matched !== true)
    throw Error("SEASON1_DATABASE_SESSION_UNVERIFIED");
}

export function season1TlsOptions(transport, supabaseRootCaPem) {
  const ssl = { rejectUnauthorized: true, servername: transport.host };
  if (transport.mode === "direct") return ssl;
  if (transport.mode !== "supavisor-session")
    throw Error("SEASON1_DATABASE_TRANSPORT_UNVERIFIED");
  let certificate;
  try {
    if (
      typeof supabaseRootCaPem === "string" &&
      supabaseRootCaPem.length < 8192
    )
      certificate = new X509Certificate(supabaseRootCaPem);
  } catch {
    // Keep parser diagnostics out of release logs.
  }
  if (
    !certificate?.ca ||
    certificate.fingerprint256.replaceAll(":", "").toLowerCase() !==
      supabaseRootFingerprint
  )
    throw Error("SEASON1_DATABASE_TRUST_ANCHOR_UNVERIFIED");
  // Reserialize the one verified certificate. Additional PEM blocks cannot
  // introduce another trust anchor.
  return { ...ssl, ca: certificate.toString() };
}

export function season1PoolOptions(
  route,
  fixed,
  user,
  password,
  rootCaPem,
  onVerifiedSession,
) {
  const { mode, host, port, projectRef, database } = validateSeason1Transport(
    route,
    fixed,
  );
  if (
    typeof user !== "string" ||
    !login.test(user) ||
    prohibitedLogin.has(user)
  )
    throw Error("SEASON1_DATABASE_LOGIN_UNVERIFIED");
  if (typeof password !== "string" || !password)
    throw Error("SEASON1_ENROLLED_CONNECTION_UNAVAILABLE");
  return {
    host,
    port: Number(port),
    database,
    user: mode === "supavisor-session" ? `${user}.${projectRef}` : user,
    password,
    ssl: season1TlsOptions({ mode, host }, rootCaPem),
    max: 1,
    connectionTimeoutMillis: 5000,
    // Run on the checked-out session before any release transaction. The
    // pooler does not need to forward client startup GUCs.
    async onConnect(client) {
      await client.query("set lock_timeout = '10s'");
      await client.query("set statement_timeout = '1min'");
      const nonce = randomUUID();
      const probe = await client.query(
        "select pg_catalog.set_config('econmind.season1_transport_nonce', $1, false), pg_catalog.pg_backend_pid() as pid",
        [nonce],
      );
      const session = { user, database, nonce, pid: probe.rows[0]?.pid };
      await verifySeason1BoundSession(client, session);
      onVerifiedSession?.(session);
    },
  };
}
