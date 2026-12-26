import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { worldGet } from "./preopen-login-native-release.mjs";
const H = (x) => createHash("sha256").update(x).digest("hex");
const base = readFileSync(process.argv[2], "utf8");
let actual = readFileSync(process.argv[3], "utf8");
assert.equal(
  H(base),
  "3e3cd5d793531e37e978d8257f41e4920265f581b12143b12ff1d50f6f5d12d6",
);
const start = base.indexOf("  season1-native-preopen-query-preflight:\n"),
  end = base.indexOf("  season1-native-c-source-preflight:\n", start);
assert.ok(start > 0 && end > start);
let block = base
  .slice(start, end)
  .replaceAll(
    "season1-native-preopen-query-preflight",
    "season1-native-preopen-login-preflight",
  )
  .replaceAll(
    "season1-native-preopen-query-protected",
    "season1-native-preopen-login-protected",
  )
  .replaceAll(
    "INSTALL_WORLD_SEASON1_NATIVE_PREOPEN_QUERY'",
    "ENROLL_WORLD_SEASON1_NATIVE_PREOPEN_MACHINE_LOGINS'",
  )
  .replaceAll(
    "SEASON1_NATIVE_PREOPEN_QUERY_MANIFEST",
    "SEASON1_NATIVE_PREOPEN_LOGIN_MANIFEST",
  )
  .replaceAll(
    "SEASON1_PREOPEN_QUERY_PREFLIGHT_PROTECTION",
    "SEASON1_PREOPEN_LOGIN_PREFLIGHT_PROTECTION",
  )
  .replaceAll(
    "preopen-query-native-release.mjs",
    "preopen-login-native-release.mjs",
  )
  .replaceAll("world-native-preopen-query", "world-native-preopen-login")
  .replace(
    "Seal exact PREOPEN query identity",
    "Seal non-secret PREOPEN machine login metadata",
  )
  .replace(
    "Install approved NOLOGIN query identity once and read back",
    "Enroll five approved fixed machine identities once and read back",
  );
const token =
  "          SUPABASE_ACCESS_TOKEN: " +
  String.fromCharCode(36) +
  "{{ secrets.SUPABASE_ACCESS_TOKEN }}";
const verifiers =
  "          SEASON1_PREOPEN_LOGIN_SCRAM_VERIFIERS: " +
  String.fromCharCode(36) +
  "{{ secrets.SEASON1_PREOPEN_LOGIN_SCRAM_VERIFIERS }}";
assert.equal(block.split(token).length, 2);
block = block.replace(token, token + "\n" + verifiers);
let expected = base.slice(0, end) + block + base.slice(end);
const lead = "run-name: " + String.fromCharCode(36) + "{{ ";
const exact = (from, to) => {
  assert.equal(expected.split(from).length, 2);
  expected = expected.replace(from, () => to);
};
exact(
  lead,
  lead +
    "inputs.confirmation == 'ENROLL_WORLD_SEASON1_NATIVE_PREOPEN_MACHINE_LOGINS' && format('Season 1 native PREOPEN machine login enrollment {0}', inputs.season1_manifest_sha256) || ",
);
exact(
  "INSTALL_WORLD_SEASON1_NATIVE_PREOPEN_QUERY, INSTALL_WORLD_SEASON1_NATIVE_C_FINANCE_SOCIAL_SOURCE",
  "INSTALL_WORLD_SEASON1_NATIVE_PREOPEN_QUERY, ENROLL_WORLD_SEASON1_NATIVE_PREOPEN_MACHINE_LOGINS, INSTALL_WORLD_SEASON1_NATIVE_C_FINANCE_SOCIAL_SOURCE",
);
exact(
  "or fixed query-identity manifest",
  "or fixed query-identity/machine-login non-secret manifest",
);
// #271 exact PREOPEN splice remains the fixed predecessor. The only
// additional change is the separately reviewed #263 Industry compact route:
// its original two run-name/help insertions and two-job suffix, pinned bytes.
assert.equal(
  H(expected),
  "5af6b3c3a8664eb1b5dbd26ab9198b22dd048d473f55b8152ff56d8840376a63",
);
// #312: only the exact separately protected first-epoch route may be added.
// Restore the previous workflow before running all historical route assertions.
const firstMarker = "  # Explicit, independently reviewed first V2 permit; never launches the season.\n";
const firstEnd = "  season1-native-epoch-install-preflight:\n";
assert.equal(actual.split(firstMarker).length,2);
assert.equal(actual.split(firstEnd).length,2);
const firstStart=actual.indexOf(firstMarker),firstLimit=actual.indexOf(firstEnd,firstStart);
assert.ok(firstStart>0&&firstLimit>firstStart);
assert.equal(H(actual.slice(firstStart,firstLimit)),"79fb2dba74bcafdc4758ce41d280e030c7b8df112e644920b5b93396fdc37b26");
actual=actual.slice(0,firstStart)+actual.slice(firstLimit);
const firstLead="inputs.confirmation == 'ISSUE_ONE_PREOPEN_EPOCH_NO_START' && format('Season 1 native PREOPEN epoch issuance {0}', inputs.season1_manifest_sha256) || ";
const firstHelp="ISSUE_ONE_PREOPEN_EPOCH_NO_START, RELEASE_WORLD_V2";
assert.equal(actual.split(firstLead).length,2);
assert.equal(actual.split(firstHelp).length,2);
actual=actual.replace(firstLead,"").replace(firstHelp,"RELEASE_WORLD_V2");
// C original registrar adds only its exact two-job suffix and two input/title
// additions. Preserve the byte-identical predecessor and all old assertions.
const originalMarker = "\n\n  # Original C registration only:";
assert.equal(actual.split(originalMarker).length, 2);
const originalAt = actual.indexOf(originalMarker);
assert.equal(H(actual.slice(originalAt)), "b1410696593bec1d9985dbf7837028a1991150737afa82f11114e5da766f18ae");
actual = actual.slice(0, originalAt) + "\n";
const originalLead = "inputs.confirmation == 'REGISTER_WORLD_SEASON1_NATIVE_C_INDUSTRY_ORIGINAL_NO_START' && format('Season 1 native C industry original registration {0}', inputs.season1_manifest_sha256) || inputs.confirmation == 'REGISTER_WORLD_SEASON1_NATIVE_C_RENT_ORIGINAL_NO_START' && format('Season 1 native C rent original registration {0}', inputs.season1_manifest_sha256) || ";
const originalHelp = "GRANT_WORLD_SEASON1_NATIVE_RENT_COMPACT_OWNER_EXEC, REGISTER_WORLD_SEASON1_NATIVE_C_INDUSTRY_ORIGINAL_NO_START, or REGISTER_WORLD_SEASON1_NATIVE_C_RENT_ORIGINAL_NO_START";
assert.equal(actual.split(originalLead).length, 2);
assert.equal(actual.split(originalHelp).length, 2);
actual = actual.replace(originalLead, "").replace(originalHelp, "or GRANT_WORLD_SEASON1_NATIVE_RENT_COMPACT_OWNER_EXEC");
assert.equal(H(actual), "2e7a9230f5bcfc87ef7a9ac182f7d842ef9bb947b1397d469dc8d9203ad0d373");

// #298: strip only the pinned C installation addition before historical checks.
const cMarker = "\n  season1-native-continuous-foundation-preflight:\n";
const cEnd = "\n  season1-native-epoch-install-preflight:\n";
assert.equal(actual.split(cMarker).length, 2);
assert.equal(actual.split(cEnd).length, 2);
const cfi=actual.indexOf(cMarker), cfe=actual.indexOf(cEnd,cfi);
assert.ok(cfi>0 && cfe>cfi);
assert.equal(H(actual.slice(cfi,cfe)), "04ed68ea39d4721765ea4b8debe746c3fd29709da2c08e18770926193c9a0d0d");
actual=actual.slice(0,cfi)+actual.slice(cfe);
const cLead="inputs.confirmation == 'INSTALL_WORLD_SEASON1_NATIVE_CONTINUOUS_FOUNDATION' && format('Season 1 native continuous foundation installation {0}', inputs.season1_manifest_sha256) || ";
const cHelp="INSTALL_WORLD_SEASON1_NATIVE_CONTINUOUS_FOUNDATION, ";
assert.equal(actual.split(cLead).length,2);
assert.equal(actual.split(cHelp).length,2);
actual=actual.replace(cLead,"").replace(cHelp,"");
// #297 adds a separately reviewed, source-pinned epoch installation route.
// Strip only its byte-exact two-job block and two input/title additions.
// The previous login/query/compact/rent protections must still pass unchanged.
const epochMarker = "\n  season1-native-epoch-install-preflight:\n";
const epochEnd = "\n  season1-native-preopen-preflight:\n";
assert.equal(actual.split(epochMarker).length, 2);
assert.equal(actual.split(epochEnd).length, 2);
const ei = actual.indexOf(epochMarker);
const ee = actual.indexOf(epochEnd, ei);
assert.ok(ei > 0 && ee > ei);
assert.equal(H(actual.slice(ei, ee)), "24cc8ff44426c34eb14359014366a87335388bd0054c6f08c6076a8804f7b28e");
actual = actual.slice(0, ei) + actual.slice(ee);
const epochLead = "inputs.confirmation == 'INSTALL_WORLD_SEASON1_NATIVE_PREOPEN_EPOCH_V2' && format('Season 1 native PREOPEN epoch installation {0}', inputs.season1_manifest_sha256) || ";
const epochHelp = "INSTALL_WORLD_SEASON1_NATIVE_PREOPEN, INSTALL_WORLD_SEASON1_NATIVE_PREOPEN_EPOCH_V2, INSTALL_WORLD_SEASON1_NATIVE_PREOPEN_QUERY";
assert.equal(actual.split(epochLead).length, 2);
assert.equal(actual.split(epochHelp).length, 2);
actual = actual.replace(epochLead, "").replace(epochHelp, "INSTALL_WORLD_SEASON1_NATIVE_PREOPEN, INSTALL_WORLD_SEASON1_NATIVE_PREOPEN_QUERY");

// #288 adds a separately scoped owner-EXEC release. Require its exact
// two-job block and three exact input/title edits; then restore the
// byte-identical predecessor and run every existing PREOPEN check.
const compactMarker = "\n  season1-native-compact-owner-exec-preflight:\n";
const compactEnd = "\n  season1-native-industry-compact-preflight:\n";
assert.equal(actual.split(compactMarker).length, 2);
assert.equal(actual.split(compactEnd).length, 2);
const ci = actual.indexOf(compactMarker);
const ce = actual.indexOf(compactEnd, ci);
assert.ok(ci > 0 && ce > ci);
assert.equal(
  H(actual.slice(ci, ce)),
  "822724561205dc8922322eb4eb18013f1bc10913714c721d31a955405050a23f",
);
actual = actual.slice(0, ci) + actual.slice(ce);
const restoreExact = (from, to) => {
  assert.equal(actual.split(from).length, 2);
  actual = actual.replace(from, () => to);
};
restoreExact(
  "inputs.confirmation == 'GRANT_WORLD_SEASON1_NATIVE_INDUSTRY_COMPACT_OWNER_EXEC' && format('Season 1 native Industry compact owner EXEC grant {0}', inputs.season1_manifest_sha256) || inputs.confirmation == 'GRANT_WORLD_SEASON1_NATIVE_RENT_COMPACT_OWNER_EXEC' && format('Season 1 native beneficial rent compact owner EXEC grant {0}', inputs.season1_manifest_sha256) || ",
  "",
);
restoreExact(
  "INSTALL_WORLD_SEASON1_NATIVE_BENEFICIAL_RENT_SCHEMA, PUBLISH_WORLD_SEASON1_NATIVE_BENEFICIAL_RENT_COMPACT, GRANT_WORLD_SEASON1_NATIVE_INDUSTRY_COMPACT_OWNER_EXEC, or GRANT_WORLD_SEASON1_NATIVE_RENT_COMPACT_OWNER_EXEC\n",
  "INSTALL_WORLD_SEASON1_NATIVE_BENEFICIAL_RENT_SCHEMA, or PUBLISH_WORLD_SEASON1_NATIVE_BENEFICIAL_RENT_COMPACT\n",
);
restoreExact(
  "Canonical non-secret exact Office custody or compact owner EXEC manifest",
  "Canonical non-secret exact Office schema-only custody installation manifest",
);
assert.equal(
  H(actual),
  "f61ec1d298a03a8527b39a9814a05a773387715c76d52367698aa59b183e3b32",
);
// The independently reviewed rent routes append only their fixed suffix and
// run-name/help additions. Strip exactly that pinned extension, then retain the
// original byte-for-byte PREOPEN/Industry regression below.
const rentMarker = "\n  season1-native-rent-preflight:\n";
assert.equal(actual.split(rentMarker).length, 2);
const rentSuffix = actual.slice(actual.indexOf(rentMarker));
assert.equal(
  H(rentSuffix),
  "5128b85e6ac6735cc0cbe52b72a8b62f23025db811e9510a8a25c69af1fb6c50",
);
actual = actual.slice(0, actual.indexOf(rentMarker));
const rentLead =
  "inputs.confirmation == 'INSTALL_WORLD_SEASON1_NATIVE_BENEFICIAL_RENT_SCHEMA' && format('Season 1 native beneficial rent schema installation {0}', inputs.season1_manifest_sha256) || inputs.confirmation == 'PUBLISH_WORLD_SEASON1_NATIVE_BENEFICIAL_RENT_COMPACT' && format('Season 1 native beneficial rent compact publication {0}', inputs.season1_manifest_sha256) || ";
const rentHelp =
  "INSTALL_WORLD_SEASON1_NATIVE_INDUSTRY_SCHEMA, PUBLISH_WORLD_SEASON1_NATIVE_INDUSTRY_COMPACT, INSTALL_WORLD_SEASON1_NATIVE_BENEFICIAL_RENT_SCHEMA, or PUBLISH_WORLD_SEASON1_NATIVE_BENEFICIAL_RENT_COMPACT\n";
assert.equal(actual.split(rentLead).length, 2);
assert.equal(actual.split(rentHelp).length, 2);
actual = actual
  .replace(rentLead, "")
  .replace(
    rentHelp,
    "INSTALL_WORLD_SEASON1_NATIVE_INDUSTRY_SCHEMA, or PUBLISH_WORLD_SEASON1_NATIVE_INDUSTRY_COMPACT\n",
  );
assert.equal(
  H(actual),
  "7f43654e1931b565e3059ee47e2b9ba21a00915ed69c01008935a79a74d36c09",
);
const industryMarker = "\n  season1-native-industry-compact-preflight:\n";
assert.equal(actual.split(industryMarker).length, 2);
const industrySuffix = actual.slice(actual.indexOf(industryMarker));
assert.equal(
  H(industrySuffix),
  "dee1254e3b1ccf9c78e50ec04e69305ea6820d12c19c15f0d1860a6ac7ddd5b4",
);
exact(
  lead,
  lead +
    "inputs.confirmation == 'PUBLISH_WORLD_SEASON1_NATIVE_INDUSTRY_COMPACT' && format('Season 1 native Industry compact publication {0}', inputs.season1_manifest_sha256) || ",
);
exact(
  "or INSTALL_WORLD_SEASON1_NATIVE_INDUSTRY_SCHEMA\n",
  "INSTALL_WORLD_SEASON1_NATIVE_INDUSTRY_SCHEMA, or PUBLISH_WORLD_SEASON1_NATIVE_INDUSTRY_COMPACT\n",
);
expected += industrySuffix;
assert.equal(actual, expected);
assert.equal(
  H(actual),
  "7f43654e1931b565e3059ee47e2b9ba21a00915ed69c01008935a79a74d36c09",
);
assert.equal(block.split(verifiers).length, 2);
assert.ok(
  block.indexOf(verifiers) >
    block.indexOf(
      "Enroll five approved fixed machine identities once and read back",
    ),
);
assert.match(
  block,
  /environment: \$\{\{ needs\.season1-native-preopen-login-preflight\.outputs\.environment \}\}/,
);
let retries = 0;
const pauses = [];
const r = await worldGet(
  "/repos/samuelq800/econmind-os-world-simulation/pulls/298",
  "fixture",
  async () =>
    ++retries < 4
      ? { ok: false, status: 403, headers: new Headers() }
      : { ok: true, json: async () => ({ merged: true }) },
  async (d) => pauses.push(d),
);
assert.deepEqual(r, { merged: true });
assert.equal(retries, 4);
assert.deepEqual(pauses, [250, 500, 1000]);
await assert.rejects(
  worldGet(
    "/repos/samuelq800/econmind-os-world-simulation/pulls/999",
    "fixture",
    () => {},
  ),
  /WORLD_ROUTE/,
);
console.log(
  "PREOPEN_LOGIN_NATIVE_PROTECTED_ROUTE_NO_SECRET_OUTSIDE_EXECUTE_PASS",
);
