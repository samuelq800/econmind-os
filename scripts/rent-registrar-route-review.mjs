/** Source review only: no production DB client, credential access or executable release route. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
const sha = (x) => createHash("sha256").update(x).digest("hex");
const PINS = Object.freeze({
  archive: "2101f72431484957742d087070dd434b8c78c09ff994e723ca7e61e6ec52ad72",
  bundle: "2bb1999d9c2f67277d0252237887a73227fc60909d2883d2eb642e6811c7bf02",
  manifestFile:
    "bfd94ee0041a0a5af16a028b0abe8d8ee9f61e108b678718a69c68cff81a27ba",
  manifest: "b2c983dc57e81f06cb554bf728e807e3852b59b4cc3278def8842ee28863faf5",
  scope: "03ca2ac49c6021837159fb4fb8a01e26f61e1b24babf623e78cf70a64c26e14a",
  registrar: "d95231df627c3c0154444ab218bf57f9f7c1a331711888a0caef5e3f4c900ec5",
  compactReader:
    "40dc52fb6aacf71791ed9a6671264a98f43def5016239b4bf3d5ad3cd0675be4",
  canonicalHelper:
    "860c859541b65732ddb42cebb4c77259ec7c125355acfe9e1a46d8a520edbfa1",
  originalDue:
    "a856efdb0b7fa0f7d709b6de80df4fa67e1247c4ec03551fd600ecb7297410fb",
  os: "b2d0033f2249b61e898a3d614339e5099e2d9fe9",
  world: "f8aafb518182fa6c9e321e7f0fd8623ffebc2ef0",
});
export function review(bundleBytes, manifestBytes) {
  assert.equal(sha(bundleBytes), PINS.bundle);
  assert.equal(sha(manifestBytes), PINS.manifestFile);
  const bundle = JSON.parse(bundleBytes),
    manifest = JSON.parse(manifestBytes);
  assert.equal(bundleBytes.length, 645032);
  assert.equal(manifestBytes.length, 27377);
  assert.equal(manifest.manifest_sha256, PINS.manifest);
  assert.equal(manifest.archive_sha256, PINS.archive);
  assert.equal(manifest.bundle_bytes, bundleBytes.length);
  assert.equal(manifest.bundle_sha256, PINS.bundle);
  assert.equal(manifest.scope_tuple_sha256, PINS.scope);
  assert.equal(bundle.worldId, manifest.world_id);
  assert.equal(bundle.seedId, manifest.seed_id);
  assert.equal(bundle.seedFingerprint, manifest.seed_fingerprint);
  assert.equal(bundle.parentSeedFingerprint, manifest.parent_seed_fingerprint);
  assert.equal(bundle.receipts.length, 70);
  assert.equal(manifest.scope_tuples.length, 70);
  const countryIds = new Set(),
    leaseIds = new Set(),
    groupKeys = new Set(),
    accounts = new Set();
  let leases = 0,
    groups = 0,
    subaccounts = 0;
  for (let i = 0; i < 70; i++) {
    const r = bundle.receipts[i],
      t = manifest.scope_tuples[i];
    assert.equal(r.countryId, "COUNTRY_" + String(i + 1).padStart(2, "0"));
    assert.equal(t[0], r.countryId);
    assert.equal(t[1], r.fingerprint);
    assert.equal(t[2], r.supplementalSourceId);
    assert.equal(t[4], r.reclassificationBatchId);
    assert.equal(r.rentPaidAtOpening, "0");
    assert.equal(r.rentAccruedAtOpening, "0");
    assert.ok(!countryIds.has(r.countryId));
    countryIds.add(r.countryId);
    const localGroups = new Set(r.groups.map((g) => g.groupId));
    assert.equal(localGroups.size, r.groups.length);
    for (const l of r.leases) {
      assert.ok(!leaseIds.has(l.leaseId));
      leaseIds.add(l.leaseId);
      assert.ok(localGroups.has(l.landlordGroupId));
      assert.ok(localGroups.has(l.tenantGroupId));
      assert.ok(Number(l.periodTicks) > 0);
      assert.ok(Number(l.endTick) > Number(l.startTick));
      ++leases;
    }
    for (const g of r.groups) {
      const k = r.countryId + ":" + g.groupId;
      assert.ok(!groupKeys.has(k));
      groupKeys.add(k);
      groups++;
    }
    for (const a of r.subaccounts) {
      assert.ok(localGroups.has(a.groupId));
      assert.ok(!accounts.has(a.account));
      accounts.add(a.account);
      subaccounts++;
    }
  }
  assert.equal(leases, 244);
  assert.equal(groups, 488);
  assert.equal(subaccounts, 488);
  // First/later due exact count is proven by separate native fixture, not guessed from a source field.
  return {
    classification: "SOURCE_REVIEW_ONLY_ABORT_BEFORE_EXECUTION",
    authority: "NONE",
    requiresIndependentProtectedNativeApproval: true,
    executionDisabled: true,
    pins: PINS,
    counts: { countries: 70, leases, groups, subaccounts },
    checklist: [
      "Verify native workflow, exact source, actor and unexpired approval; no token in preflight or render.",
      "Fresh read-only preflight: exact target, H0, original admission, manifest and all 70 scope tuples; empty 4 rent original/publication/revocation tables; fixed owner/publisher/reader roles and exact registrar/compactor/helper source.",
      "Do not repeat compact publication or change existing owner-only helper EXEC; compare function ACL and role graph before/after.",
      "One bounded serializable transaction; lock H0 and recheck; native parameterized registrar once using exact 645032-byte bundle. No DDL, new login, role activation, change to runtime authorization or TEST_ONLY publication.",
      "Existing admin-only fixed NOLOGIN role edge: temporarily use SET-only non-INHERIT non-ADMIN publisher, reset and remove only that exact temporary edge. Read under temporary owner if required, then restore exact original role graph.",
      "Compare all 70 originals receipt bytes, fingerprints and 244 lease/488 group/488 account identities; ensure zero opening rent, original tables and revocations intact; any mismatch rolls back.",
      "Fresh post-commit read-only reconciliation, exact source counts, no new permit or start; never blind retry on unknown commit. Due/runtime binding remains separate protected scope.",
    ],
  };
}
const [bundle, manifest, out] = process.argv.slice(2);
if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  assert.ok(bundle && manifest && out);
  const b = readFileSync(bundle),
    m = readFileSync(manifest);
  const r = review(b, m);
  assert.throws(() => review(Buffer.concat([b, Buffer.from(" ")]), m));
  assert.throws(() => review(b, Buffer.concat([m, Buffer.from(" ")])));
  const bytes = Buffer.from(JSON.stringify(r));
  writeFileSync(out, bytes, { flag: "wx" });
  console.log(
    JSON.stringify({
      pass: true,
      negative: 2,
      counts: r.counts,
      authority: r.authority,
      sha: sha(bytes),
    }),
  );
}
