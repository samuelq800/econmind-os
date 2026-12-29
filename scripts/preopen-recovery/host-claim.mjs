// Run by the single approved host signer. This helper never launches a service,
// writes a ref or talks to a database. Never delete a claim on failure.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createPrivateKey, createPublicKey, sign, verify } from 'node:crypto';
import { hostKeySha256, sealWriterHandoff } from '../preopen-ticket-encrypted-handoff-review.mjs';
import { need, sha, parse, old, exact } from './evidence.mjs';
const encode = (x) => Buffer.from(JSON.stringify(x));
function check(a, arm, now) {
  const c = arm.challenge;
  need(
    exact(c, [
      'schema',
      'runId',
      'attempt',
      'intentSha256',
      'hostKeySha256',
      'nonce',
      'recipientPublicKey',
      'expiresAt',
    ]) &&
      c.schema === 'preopen-writer-handoff-challenge-v1' &&
      /^[a-f0-9]{64}$/.test(c.nonce) &&
      createPublicKey({ format: 'der', type: 'spki', key: Buffer.from(c.recipientPublicKey, 'base64') })
        .asymmetricKeyType === 'x25519',
    'CHALLENGE',
  );
  need(
    exact(arm, ['challenge', 'armedAt']) &&
      c.runId === a.runId &&
      c.attempt === 1 &&
      c.intentSha256 === a.manifest &&
      c.hostKeySha256 === a.hostKeySha256 &&
      Number.isSafeInteger(arm.armedAt) &&
      arm.armedAt <= now &&
      now - arm.armedAt < 55000 &&
      Date.parse(c.expiresAt) === arm.armedAt + 175000 &&
      Date.parse(a.i.expiresAt) - now >= 120000,
    'ARM',
  );
}
const proof = (a, arm, kind, blob) =>
  encode({
    schema: 'preopen-recovery-claim-v1',
    kind,
    manifest: a.manifest,
    run: a.runId,
    predecessor: a.typedTicketSha256,
    arm: sha(encode(arm)),
    blob: sha(blob),
  });
const keyOf = (a) =>
  createPublicKey({
    format: 'der',
    type: 'spki',
    key: Buffer.from(a.envelope.hostAttestation.hostPublicKey, 'base64'),
  });
function keep(root, name, bytes) {
  const fd = fs.openSync(path.join(root, name), 'wx', 0o600);
  try {
    fs.writeFileSync(fd, bytes);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  const dir = fs.openSync(root, 'r');
  try {
    fs.fsyncSync(dir);
  } finally {
    fs.closeSync(dir);
  }
}
export function host(mode, root, key, a, arm, journal, now = Date.now()) {
  check(a, arm, now);
  const stat = fs.lstatSync(root);
  need(
    stat.isDirectory() &&
      fs.realpathSync(root) === root &&
      stat.uid === process.getuid() &&
      (stat.mode & 0o077) === 0,
    'STORE',
  );
  const pub = createPublicKey(key).export({ format: 'der', type: 'spki' }).toString('base64');
  need(hostKeySha256(pub) === a.hostKeySha256, 'KEY');
  const name = 'predecessor-' + old.run;
  const claim = sign(null, proof(a, arm, 'claim', Buffer.alloc(0)), key);
  if (mode === 'claim') {
    // Atomic create on the one persistent host. A crash, retry, changed run,
    // different ref or different intent for #58 all consume this same slot.
    keep(root, name, claim);
    keep(root, 'run-' + a.runId, claim);
    keep(root, 'intent-' + a.claimed, claim);
    // Timestamp the barrier only after all three exclusive files and their
    // directory entries have been synchronized. A pre-existing writer fails.
    const claimedAt = Date.now();
    check(a, arm, claimedAt);
    const ready = sign(null, proof(a, arm, 'durable', encode(claimedAt)), key).toString('base64');
    keep(root, name + '-ready', encode({ claimedAt, ready }));
    return 'RECOVERY_CLAIM_DURABLE';
  }
  need(
    mode === 'seal' &&
      [name, 'run-' + a.runId, 'intent-' + a.claimed].every((n) =>
        fs.readFileSync(path.join(root, n)).equals(claim),
      ),
    'CLAIM',
  );
  const { claimedAt, ready } = JSON.parse(fs.readFileSync(path.join(root, name + '-ready'), 'utf8'));
  need(
    verify(null, proof(a, arm, 'durable', encode(claimedAt)), keyOf(a), Buffer.from(ready, 'base64')),
    'DURABLE_BARRIER',
  );
  keep(root, name + '-spent', claim);
  const raw = sealWriterHandoff(arm.challenge, journal, new Date(now).toISOString(), key, now);
  const signature = sign(null, proof(a, arm, 'sealed', raw), key);
  return JSON.stringify({
    claimedAt,
    ready,
    claim: claim.toString('base64'),
    signature: signature.toString('base64'),
    ciphertext: raw.toString('base64'),
  });
}
export function verifyClaim(a, arm, wire, now = Date.now()) {
  check(a, arm, now);
  const b = JSON.parse(wire.toString('utf8'));
  need(
    encode(b).equals(wire) && exact(b, ['claimedAt', 'ready', 'claim', 'signature', 'ciphertext']),
    'WIRE',
  );
  const decode = (x) => {
    const r = Buffer.from(x, 'base64');
    need(x === r.toString('base64'), 'ENCODING');
    return r;
  };
  const raw = decode(b.ciphertext),
    publicKey = keyOf(a);
  need(
    Number.isSafeInteger(b.claimedAt) &&
      arm.armedAt <= b.claimedAt &&
      b.claimedAt <= now &&
      verify(null, proof(a, arm, 'durable', encode(b.claimedAt)), publicKey, decode(b.ready)) &&
      verify(null, proof(a, arm, 'claim', Buffer.alloc(0)), publicKey, decode(b.claim)) &&
      verify(null, proof(a, arm, 'sealed', raw), publicKey, decode(b.signature)),
    'HOST_SEAL',
  );
  return { raw, claimedAt: b.claimedAt };
}
if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  try {
    const [, , mode, armPath, manifestPath, approved, runId] = process.argv;
    const arm = JSON.parse(fs.readFileSync(armPath, 'utf8'));
    const a = parse(fs.readFileSync(manifestPath, 'utf8'), approved, runId);
    const key = createPrivateKey(fs.readFileSync(process.env.PREOPEN_HOST_KEY_FILE));
    process.stdout.write(
      host(
        mode,
        '/var/lib/econmind/preopen-recovery-claims',
        key,
        a,
        arm,
        mode === 'seal' ? fs.readFileSync(0) : null,
      ),
    );
  } catch {
    console.error('RECOVERY_HOST_HOLD');
    process.exitCode = 1;
  }
}
