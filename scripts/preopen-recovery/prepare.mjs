// Offline only. Input is explicit reviewed JSON. Never fetches, dispatches,
// starts a resident, claims an attempt or reads a production secret.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { canonical } from '../season1-dual-admin-atomic-import.mjs';
import { reviewEpochIntent } from '../epoch-issuer-intent-review.mjs';
import { old, exact, need, sha, validateDispatch } from './evidence.mjs';
export function prepare(input, rows, now = Date.now()) {
  need(
    Array.isArray(rows) &&
      rows.length === 1 &&
      exact(rows[0], [
        'registration_ref',
        'native_run_id',
        'authority_sha256',
        'typed_ticket_sha256',
        'observed_at',
      ]),
    'DISCOVERY',
  );
  const r = rows[0];
  need(
    typeof r.registration_ref === 'string' &&
      /^[A-Z][A-Z0-9_-]{0,255}$/.test(r.registration_ref) &&
      r.native_run_id === old.run &&
      r.authority_sha256 === old.sha &&
      Date.parse(r.observed_at) >= Date.parse(old.until) &&
      Date.parse(r.observed_at) <= now &&
      new Date(r.observed_at).toISOString() === r.observed_at,
    'DISCOVERY_ROW',
  );
  need(exact(input, ['envelope', 'B', 'C', 'cEnvelope', 'protection']), 'REVIEW_INPUT');
  const x = structuredClone(input),
    i = x.envelope.intent;
  need(
    i.priorUnregisteredAttemptRef === null || i.priorUnregisteredAttemptRef === r.registration_ref,
    'REF_CONFLICT',
  );
  i.priorUnregisteredAttemptRef = r.registration_ref;
  const manifest = canonical({
    ...x,
    purpose: 'RECOVER_EXPIRED_PREOPEN_EPOCH1_REGISTER_NO_START',
    typedTicketSha256: r.typed_ticket_sha256,
    cClaimed: sha(canonical(x.cEnvelope)),
    claimed: reviewEpochIntent(i, now).intentSha256,
  });
  const digest = sha(manifest);
  validateDispatch(manifest, digest, now);
  return { manifest, digest };
}
if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  try {
    const read = (p) => JSON.parse(readFileSync(p, 'utf8'));
    const { manifest, digest } = prepare(read(process.argv[2]), read(process.argv[3]));
    process.stderr.write(digest + '\n');
    process.stdout.write(manifest);
  } catch {
    console.error('RECOVERY_INPUT_INCOMPLETE');
    process.exitCode = 1;
  }
}
