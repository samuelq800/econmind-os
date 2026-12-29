import { Client } from 'pg';
import { FIXED } from '../season1-dual-admin-atomic-import.mjs';
import { need, exact } from './evidence.mjs';
const roles = ['release', 'fact', 'state'];
const rpc = {
  release: 'register_preopen_epoch(text,text)',
  fact: 'read_preopen_epoch_fact(text)',
  state: 'read_preopen_epoch_current(text)',
};
const identity = `select session_user as login,current_user as effective,system_user as auth,
 current_setting('transaction_isolation') as isolation,current_setting('role') as role,
 current_setting('transaction_read_only') as ro, pg_backend_pid() as pid,
 to_char(backend_start at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as backend,
 usesysid::text as oid,has_function_privilege(session_user,$1,'EXECUTE') as allowed,
 not (rolinherit or rolsuper or rolcreaterole or rolcreatedb or rolreplication or rolbypassrls)
 and rolcanlogin and not exists(select from pg_auth_members where member=r.oid) as scoped
 from pg_stat_activity a join pg_roles r on a.usesysid=r.oid
 where pid=pg_backend_pid() and datname='postgres' and backend_type='client backend' and not pg_is_in_recovery()`;
async function identify(client, k) {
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
      Number.isSafeInteger(x.pid) &&
      x.pid > 0 &&
      /^\d+$/.test(x.oid) &&
      /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/.test(x.backend),
    'SCRAM',
  );
  return x;
}
export async function sessions() {
  const connections = {},
    identities = {};
  let dead = false,
    used = false;
  const close = () => Promise.allSettled(Object.values(connections).map((c) => c.end()));
  try {
    for (const k of roles) {
      const host = 'db.' + FIXED.projectRef + '.supabase.co';
      const client = (connections[k] = new Client({
        host,
        port: 5432,
        user: 'world_v2_preopen_' + k,
        database: 'postgres',
        password: process.env['RECOVERY_' + k.toUpperCase() + '_PASSWORD'],
        ssl: { servername: host, rejectUnauthorized: true },
        connectionTimeoutMillis: 5000,
        query_timeout: 6500,
        statement_timeout: 5500,
        lock_timeout: 2000,
        options:
          '-c default_transaction_isolation=read\\ committed -c default_transaction_read_only=' +
          (k === 'release' ? 'off' : 'on'),
      }));
      client.on('error', () => {
        dead = true;
      });
      await client.connect();
      identities[k] = await identify(client, k);
    }
    need(new Set(roles.map((k) => identities[k].pid)).size === 3, 'DISTINCT_SESSIONS');
    // Prove all three direct backend identities on the independently pinned project.
    const links = roles.map((k) => {
      const x = identities[k];
      return `exists(select from pg_stat_activity where pid=${x.pid} and usesysid=${x.oid}::oid and usename='${x.login}' and datname=current_database() and backend_start='${x.backend}'::timestamptz)`;
    });
    const linkQuery = 'BEGIN READ ONLY; SELECT ' + links.join(' AND ') + ' as linked; ROLLBACK;';
    async function probe() {
      need(!dead, 'SESSION_LOSS');
      // These are three distinct, already-proven direct SCRAM sessions.
      // Probe independently in parallel rather than spending three successive
      // query timeouts inside the short protected issuance/registration budget.
      const observed = await Promise.all(roles.map((k) => identify(connections[k], k)));
      need(!dead, 'SESSION_LOSS');
      for (const [index, k] of roles.entries()) {
        const x = observed[index];
        need(x.pid === identities[k].pid && x.backend === identities[k].backend, 'RECONNECTED');
      }
    }
    const read = async (world) => {
      const [f, s] = await Promise.all([
        connections.fact.query('select * from world_v2.read_preopen_epoch_fact($1)', [world]),
        connections.state.query('select * from world_v2.read_preopen_epoch_current($1)', [world]),
      ]);
      return [f.rows, s.rows];
    };
    async function register(i) {
      need(!dead && !used, 'REGISTER_USED');
      used = true;
      const r = await connections.release.query(
        'select world_v2.register_preopen_epoch($1,$2) as registered',
        [i.worldId, i.registrationRef],
      );
      need(r.command === 'SELECT' && r.rowCount === 1 && r.rows[0].registered === '', 'REGISTER_ACK');
    }
    return Object.freeze({ read, probe, linkQuery, register, close });
  } catch (error) {
    await close();
    throw error;
  }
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
    const f = facts[0], s = states[0];
    if (!exact(f, [...fields, 'ordinal']) ||
        !exact(s, [...fields, 'observed', 'revoked']) || s.revoked !== false ||
        ![f,s].every(x => ['registration_ref','revision','holder_id','fencing_token','acquired']
          .every(k => x[k] === first[k])) ||
        !/^[1-9]\d{0,17}$/.test(f.ordinal) || typeof f.ordinal !== 'string') return false;
    const start = ms(first.renewed), stop = ms(first.expiry);
    for (const x of [f,s]) {
      const r = ms(x.renewed), u = ms(x.expiry);
      if (r < start || r >= stop || r > now || u - r !== 30000 ||
          u > ms(i.authorityUntil) || now + 3000 >= u) return false;
    }
    const observed = ms(s.observed);
    if (observed < ms(s.renewed) || observed > now || now-observed >= 5000) return false;
    if ((f.ordinal === '1') !== (f.renewed === first.renewed)) return false;
    return f.renewed !== s.renewed;
  } catch { return false; }
}
async function readRenewalPair(i, db, first, stop) {
  for (let reads = 0; reads < 3; reads++) {
    const rows = await db.read(i.worldId);
    const now = Date.now();
    try { return pair(i, rows, now); }
    catch (error) {
      if (error.message !== 'RECOVERY_DUAL_READ' || reads === 2 ||
          now + 6500 >= stop || !sameLeaseReadSkew(i, first, rows, now)) throw error;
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
