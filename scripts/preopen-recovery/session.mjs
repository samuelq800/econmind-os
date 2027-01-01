import { Client } from 'pg';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { season1TlsOptions } from '../season1-490-transport.mjs';
import { FIXED } from '../season1-dual-admin-atomic-import.mjs';
import { need, exact } from './evidence.mjs';
// Existing project-specific IPv4 session endpoint, never transaction mode (6543).
const host = 'aws-0-ap-northeast-1.pooler.supabase.com';
const rootCa = readFileSync(
  new URL('../fixtures/supabase-release-root-ca.pem', import.meta.url),
  'utf8',
);
const roles = Object.freeze(['release', 'fact', 'state']);
const readerRoles = Object.freeze(['fact', 'state']);
const rpc = {
  release: 'register_preopen_epoch(text,text)',
  fact: 'read_preopen_epoch_fact(text)',
  state: 'read_preopen_epoch_current(text)',
};
const identity = `select session_user as login,current_user as effective,system_user as auth,
 current_setting('transaction_isolation') as isolation,current_setting('role') as role,
 current_setting('transaction_read_only') as ro, pg_backend_pid() as pid,
 to_char(backend_start at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as backend,
 to_char(pg_postmaster_start_time() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as server,
 current_setting('econmind.preopen_recovery_nonce',true) as nonce,
 current_setting('statement_timeout') as statement_timeout,
 current_setting('lock_timeout') as lock_timeout,
 usesysid::text as oid,has_function_privilege(session_user,$1,'EXECUTE') as allowed,
 not (rolinherit or rolsuper or rolcreaterole or rolcreatedb or rolreplication or rolbypassrls)
 and rolcanlogin and not exists(select from pg_auth_members where member=r.oid) as scoped
 from pg_stat_activity a join pg_roles r on a.usesysid=r.oid
 where pid=pg_backend_pid() and datname='postgres' and backend_type='client backend' and not pg_is_in_recovery()`;
async function identify(client, k, nonce) {
  const login = 'world_v2_preopen_' + k;
  const { rows } = await client.query(identity, ['world_v2.' + rpc[k]]);
  const x = rows[0];
  need(
    rows.length === 1 &&
      x.login === login &&
      x.effective === login &&
      x.auth === 'scram-sha-256:' + login &&
      x.role === 'none' &&
      x.isolation === 'read committed' &&
      x.ro === (k === 'release' ? 'off' : 'on') &&
      x.allowed === true &&
      x.scoped === true &&
      x.nonce === nonce &&
      x.statement_timeout === '5500ms' &&
      x.lock_timeout === '2s' &&
      /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/.test(x.server) &&
      Number.isSafeInteger(x.pid) &&
      x.pid > 0 &&
      /^\d+$/.test(x.oid) &&
      /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/.test(x.backend),
    'SCRAM',
  );
  return x;
}
// pg is locked to 8.16.3. Reject non-SCRAM requests before the library
// sends credentials; successful connect must include validated SASL final.
async function connectScram(client) {
  need(
    typeof client._handleAuthSASL === 'function' &&
      typeof client._handleAuthSASLFinal === 'function' &&
      typeof client._handleAuthCleartextPassword === 'function' &&
      typeof client._handleAuthMD5Password === 'function',
    'SCRAM_CLIENT',
  );
  let began = false,
    ended = false,
    forbidden = false;
  const reject = () => {
    forbidden = true;
    client.connection.emit('error', Error('RECOVERY_SCRAM_FRONTEND'));
  };
  client._handleAuthCleartextPassword = reject;
  client._handleAuthMD5Password = reject;
  client.connection.on('authenticationSASL', () => {
    began = true;
  });
  client.connection.on('authenticationSASLFinal', () => {
    ended = true;
  });
  await client.connect();
  need(began && ended && !forbidden && client.saslSession === null, 'SCRAM_FRONTEND');
}
const guarded = `with actual as materialized (${identity}),
 guarded as materialized (select * from actual where
 pid=$2 and oid=$3 and backend=$4 and server=$5 and nonce=$6
 and login=$7 and effective=$7 and auth='scram-sha-256:' || $7
 and role='none' and isolation='read committed' and ro=$8
 and allowed and scoped and statement_timeout='5500ms' and lock_timeout='2s')`;
const bound = (k, x) => [
  'world_v2.' + rpc[k],
  x.pid,
  x.oid,
  x.backend,
  x.server,
  x.nonce,
  x.login,
  k === 'release' ? 'off' : 'on',
];
async function openSessions(activeRoles) {
  const connections = {},
    identities = {};
  let dead = false,
    used = false;
  const close = () => Promise.allSettled(Object.values(connections).map((c) => c.end()));
  try {
    for (const k of activeRoles) {
      const client = (connections[k] = new Client({
        host,
        port: 5432,
        user: 'world_v2_preopen_' + k + '.' + FIXED.projectRef,
        database: 'postgres',
        password: process.env['RECOVERY_' + k.toUpperCase() + '_PASSWORD'],
        ssl: season1TlsOptions({ mode: 'supavisor-session', host }, rootCa),
        connectionTimeoutMillis: 5000,
        query_timeout: 6500,
      }));
      client.on('error', () => {
        dead = true;
      });
      await connectScram(client);
      // Do not depend on pooler forwarding startup GUCs. Set only session-local
      // settings, then independently prove unchanged identity before use.
      await client.query(
        "set statement_timeout='5500ms'; set lock_timeout='2s'; set default_transaction_isolation='read committed'; set default_transaction_read_only=" +
          (k === 'release' ? 'off' : 'on'),
      );
      const nonce = randomUUID();
      await client.query("select set_config('econmind.preopen_recovery_nonce',$1,false)", [nonce]);
      identities[k] = await identify(client, k, nonce);
    }
    need(
      new Set(activeRoles.map((k) => identities[k].pid)).size === activeRoles.length,
      'DISTINCT_SESSIONS',
    );
    if (activeRoles === readerRoles)
      need(identities.fact.server === identities.state.server, 'READER_SERVER_DRIFT');
    // Retain B link evidence; the C public reader never exposes this query.
    const links = activeRoles.map((k) => {
      const x = identities[k];
      return `exists(select from pg_stat_activity where pid=${x.pid} and usesysid=${x.oid}::oid and usename='${x.login}' and datname=current_database() and backend_start='${x.backend}'::timestamptz and pg_postmaster_start_time()='${x.server}'::timestamptz)`;
    });
    const linkQuery = 'BEGIN READ ONLY; SELECT ' + links.join(' AND ') + ' as linked; ROLLBACK;';
    async function probe() {
      need(!dead, 'SESSION_LOSS');
      // Independently probe the distinct, already-proven SCRAM sessions.
      // Probe in parallel rather than spending successive
      // query timeouts inside the short protected issuance/registration budget.
      const observed = await Promise.all(
        activeRoles.map((k) => identify(connections[k], k, identities[k].nonce)),
      );
      need(!dead, 'SESSION_LOSS');
      for (const [index, k] of activeRoles.entries()) {
        const x = observed[index];
        need(
          ['pid', 'backend', 'oid', 'server', 'nonce'].every(
            (field) => x[field] === identities[k][field],
          ),
          'RECONNECTED',
        );
      }
    }
    const read = async (world) => {
      const [f, s] = await Promise.all([
        connections.fact.query(
          guarded +
            ' select true as session_bound, f.* from guarded left join lateral world_v2.read_preopen_epoch_fact($9) as f on true',
          [...bound('fact', identities.fact), world],
        ),
        connections.state.query(
          guarded +
            ' select true as session_bound, f.* from guarded left join lateral world_v2.read_preopen_epoch_current($9) as f on true',
          [...bound('state', identities.state), world],
        ),
      ]);
      const unpack = ({ rows }) => {
        need(rows.length > 0 && rows.every((row) => row.session_bound === true), 'READ_SESSION_DRIFT');
        const evidence = rows.map(({ session_bound, ...row }) => row);
        if (evidence.length === 1 && Object.values(evidence[0]).every((value) => value === null))
          return [];
        need(
          evidence.every((row) => typeof row.registration_ref === 'string'),
          'READ_SESSION_EVIDENCE',
        );
        return evidence;
      };
      return [unpack(f), unpack(s)];
    };
    async function register(i) {
      need(activeRoles === roles && !dead && !used, 'REGISTER_USED');
      used = true;
      const r = await connections.release.query(
        guarded + ' select world_v2.register_preopen_epoch($9,$10) as registered from guarded',
        [...bound('release', identities.release), i.worldId, i.registrationRef],
      );
      need(r.command === 'SELECT' && r.rowCount === 1 && r.rows[0].registered === '', 'REGISTER_ACK');
    }
    return activeRoles === readerRoles
      ? Object.freeze({ read, probe, close })
      : Object.freeze({ read, probe, linkQuery, register, close });
  } catch (error) {
    await close();
    throw error;
  }
}
/** Existing B entry retains its original three roles and registration API. */
export async function sessions() {
  return openSessions(roles);
}

// Read-only C lease evidence only. The authoritative primary target and
// wider C context must be independently collected by the protected C job;
// a dual-reader lease on its own never authorizes registration.
export async function openCurrentPreopenLeaseReader(intent, executionBudgetMs) {
  need(
    exact(intent, ['worldId', 'registrationRef', 'holderId', 'authorityUntil']) &&
      intent.worldId === 'WORLD_POSTWAR_GCU_OPENING_20261029_V1' &&
      typeof intent.registrationRef === 'string' &&
      /^[A-Z][A-Z0-9_-]{0,255}$/u.test(intent.registrationRef) &&
      typeof intent.holderId === 'string' &&
      /^[A-Za-z][A-Za-z0-9._:-]{0,255}$/u.test(intent.holderId) &&
      Number.isSafeInteger(executionBudgetMs) &&
      executionBudgetMs >= 1000 &&
      executionBudgetMs <= 27000 &&
      ms(intent.authorityUntil) > Date.now() + executionBudgetMs + 3000,
    'READER_INTENT',
  );
  // Never permit the B writer or management credential in this separate
  // read-only step. Only existing fixed fact/state logins are opened.
  need(
    !['RECOVERY_RELEASE_PASSWORD', 'PREOPEN_RELEASE_PASSWORD', 'SUPABASE_ACCESS_TOKEN'].some(
      (key) => process.env[key],
    ) &&
      ['RECOVERY_FACT_PASSWORD', 'RECOVERY_STATE_PASSWORD'].every(
        (key) => typeof process.env[key] === 'string' && process.env[key].length > 0,
      ),
    'READER_CREDENTIAL_SCOPE',
  );
  const pinned = Object.freeze({ ...intent });
  const db = await openSessions(readerRoles);
  let used = false;
  return Object.freeze({
    async observe() {
      need(!used, 'READER_OBSERVATION_USED');
      used = true;
      try {
        await db.probe();
        const leaseRows = await db.read(pinned.worldId);
        const now = Date.now();
        const lease = pair(pinned, leaseRows, now);
        // C cannot proceed with a first issuance; actual continuous renewal is required.
        need(lease.ordinal !== '1', 'READER_RENEWAL_REQUIRED');
        need(ms(lease.expiry) > now + executionBudgetMs + 3000, 'READER_LEASE_BUDGET');
        for (const rows of leaseRows) {
          for (const row of rows) Object.freeze(row);
          Object.freeze(rows);
        }
        return Object.freeze({
          classification: 'CURRENT_PREOPEN_LEASE_READONLY_NOT_C_AUTHORITY',
          leaseRows: Object.freeze(leaseRows),
          lease,
          checkedAt: new Date(now).toISOString(),
          canRegister: false,
          canIssue: false,
          canStart: false,
        });
      } finally {
        await db.close();
      }
    },
    close: async () => {
      used = true;
      await db.close();
    },
  });
}

const fields = [
  'registration_ref',
  'revision',
  'holder_id',
  'fencing_token',
  'acquired',
  'renewed',
  'expiry',
];
const ms = (t) => {
  const n = Date.parse(t);
  need(typeof t === 'string' && Number.isFinite(n) && new Date(n).toISOString() === t, 'TIME');
  return n;
};
export function pair(i, [facts, states], now = Date.now()) {
  const f = facts[0],
    s = states[0];
  need(
    facts.length === 1 &&
      states.length === 1 &&
      exact(f, [...fields, 'ordinal']) &&
      exact(s, [...fields, 'observed', 'revoked']) &&
      fields.every((k) => f[k] === s[k]) &&
      s.revoked === false,
    'DUAL_READ',
  );
  need(
    f.registration_ref === i.registrationRef &&
      f.holder_id === i.holderId &&
      f.fencing_token === '1' &&
      f.revision === '0' &&
      typeof f.ordinal === 'string' &&
      /^[1-9]\d{0,17}$/.test(f.ordinal),
    'LEASE',
  );
  const a = ms(f.acquired),
    r = ms(f.renewed),
    u = ms(f.expiry),
    o = ms(s.observed);
  need(
    (f.ordinal === '1' ? a === r : a < r) &&
      r <= o &&
      o <= now &&
      now - o < 5000 &&
      u - r === 30000 &&
      now + 3000 < u &&
      u <= ms(i.authorityUntil),
    'LEASE_TIME',
  );
  return f;
}
// Two independent READ COMMITTED readers may straddle a genuine renewal.
// Do not accept mismatched evidence. Retry only read-only observations of
// the same already-proven first lease, within its unexpired window.
function sameLeaseReadSkew(i, first, [facts, states], now) {
  try {
    if (facts.length !== 1 || states.length !== 1) return false;
    const f = facts[0],
      s = states[0];
    if (
      !exact(f, [...fields, 'ordinal']) ||
      !exact(s, [...fields, 'observed', 'revoked']) ||
      s.revoked !== false ||
      ![f, s].every((x) =>
        ['registration_ref', 'revision', 'holder_id', 'fencing_token', 'acquired'].every(
          (k) => x[k] === first[k],
        ),
      ) ||
      !/^[1-9]\d{0,17}$/.test(f.ordinal) ||
      typeof f.ordinal !== 'string'
    )
      return false;
    const start = ms(first.renewed),
      stop = ms(first.expiry);
    for (const x of [f, s]) {
      const r = ms(x.renewed),
        u = ms(x.expiry);
      if (
        r < start ||
        r >= stop ||
        r > now ||
        u - r !== 30000 ||
        u > ms(i.authorityUntil) ||
        now + 3000 >= u
      )
        return false;
    }
    const observed = ms(s.observed);
    if (observed < ms(s.renewed) || observed > now || now - observed >= 5000) return false;
    if ((f.ordinal === '1') !== (f.renewed === first.renewed)) return false;
    return f.renewed !== s.renewed;
  } catch {
    return false;
  }
}
async function readRenewalPair(i, db, first, stop) {
  for (let reads = 0; reads < 3; reads++) {
    const rows = await db.read(i.worldId);
    const now = Date.now();
    try {
      return pair(i, rows, now);
    } catch (error) {
      if (
        error.message !== 'RECOVERY_DUAL_READ' ||
        reads === 2 ||
        now + 6500 >= stop ||
        !sameLeaseReadSkew(i, first, rows, now)
      )
        throw error;
    }
  }
  throw Error('RECOVERY_DUAL_READ');
}
export async function verifyRenewal(i, db) {
  const first = pair(i, await db.read(i.worldId));
  need(first.ordinal === '1', 'FIRST_FACT');
  const stop = Date.parse(first.expiry) - 3000;
  while (Date.now() < stop) {
    await new Promise((resolve) => setTimeout(resolve, 750));
    const next = await readRenewalPair(i, db, first, stop);
    need(next.acquired === first.acquired, 'FENCE');
    if (next.ordinal === '1') {
      need(next.renewed === first.renewed, 'FIRST_DRIFT');
      continue;
    }
    need(
      next.renewed > first.renewed && next.renewed < first.expiry && next.expiry > first.expiry,
      'RENEWAL',
    );
    return next.ordinal;
  }
  throw Error('RECOVERY_NO_RENEWAL');
}
