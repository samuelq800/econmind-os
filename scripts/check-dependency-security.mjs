import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { checkBracesPatch } from "./check-braces-patch.mjs";
import { checkPicomatchPatch } from "./check-picomatch-patch.mjs";
import { checkMinimatchSafety } from "./check-minimatch-safety.mjs";
import { checkDomutilsBackport } from "./check-domutils-backport.mjs";

/** Every exceptional classification requires actual installed-code checks.
 * Registry input alone cannot grant an exception or mark a package safe. */
export function assessDependencyAdvisories(advisories) {
  const minimatch = checkMinimatchSafety();
  checkBracesPatch();
  checkPicomatchPatch(["2.3.2", "4.0.7"]);
  const locallyMitigated = [];
  const notApplicable = [];
  for (const advisory of advisories) {
    assert.ok(advisory.findings.length > 0);
    if (advisory.github_advisory_id === "GHSA-vfj7-8cjw-p6xm") {
      // No upstream braces release; retain only the installed/tested local patch.
      assert.equal(advisory.module_name, "braces");
      for (const finding of advisory.findings) {
        assert.equal(finding.version, "3.0.3");
        assert.equal(finding.dev, true);
      }
      locallyMitigated.push(advisory.github_advisory_id);
    } else if (advisory.github_advisory_id === "GHSA-fc5q-39xc-vjpf") {
      assertPicomatchAdvisory(advisory, ["2.3.2", "4.0.7"]);
      locallyMitigated.push(advisory.github_advisory_id);
    } else if (advisory.github_advisory_id === "GHSA-g3hv-75wg-m249") {
      // The advisory's broad <11.0.1 registry range includes legacy 3, whose
      // exact installed source has no aggressive optimizer or cloning pass.
      // Modern 10 MUST be upgraded; never accept an affected modern finding.
      assert.equal(advisory.module_name, "minimatch");
      for (const finding of advisory.findings) {
        assert.equal(finding.version, "3.1.5");
        assert.equal(finding.dev, true);
      }
      notApplicable.push({
        advisory: advisory.github_advisory_id,
        version: minimatch.legacy.version,
        sourceSha256: minimatch.legacy.sha256,
        reason: "PINNED_LEGACY_SOURCE_HAS_NO_AGGRESSIVE_OPTIMIZATION_PASS",
      });
    } else {
      assert.fail(
        `Unreviewed dependency advisory: ${advisory.github_advisory_id} ${advisory.url}`,
      );
    }
  }
  return {
    locallyMitigated,
    notApplicable,
    modernMinimatch: minimatch.modern.version,
  };
}

function assertPicomatchAdvisory(advisory, versions) {
  assert.equal(advisory.github_advisory_id, "GHSA-fc5q-39xc-vjpf");
  assert.equal(advisory.module_name, "picomatch");
  assert.ok(advisory.findings.length > 0);
  for (const finding of advisory.findings) {
    assert.ok(versions.includes(finding.version), advisory.url);
    assert.equal(finding.dev, true, advisory.url);
  }
}

// The worker has its own installed tooling and patch set. It must not inspect
// root-only braces/minimatch dependencies or inherit their audit exceptions.
export function assessAdminMailAdvisories(advisories) {
  checkPicomatchPatch(["4.0.7"]);
  for (const advisory of advisories) {
    if ([
      "GHSA-67qx-9g9r-35qr",
      "GHSA-42h4-gpjh-8xhf",
      "GHSA-qx47-vpjg-465w",
      "GHSA-f3vc-4w2g-4762",
      "GHSA-5pwf-qwq7-cwxj",
      "GHSA-pvqx-4ghw-x6gp",
      "GHSA-gvm7-35px-v4r9",
      "GHSA-2ww3-39g3-hf3x",
      "GHSA-446c-3835-9qww",
      "GHSA-fxr6-p9fv-8hh3",
      "GHSA-7qxh-jj2g-65rc",
      "GHSA-2882-6qf8-39v6",
    ].includes(advisory.github_advisory_id)) {
      assert.equal(advisory.module_name, "domutils");
      assert.ok(advisory.findings.length > 0);
      for (const finding of advisory.findings)
        assert.equal(finding.version, "3.2.2", advisory.url);
      // This is an actual worker runtime dependency, not a dev-only
      // exception. Both installed entrypoints must contain the exact
      // upstream 4.1.0 algorithm backports and pass behavioral checks.
      checkDomutilsBackport();
    } else {
      assertPicomatchAdvisory(advisory, ["4.0.7"]);
    }
  }
  return {
    locallyMitigated: advisories.map((advisory) => advisory.github_advisory_id),
  };
}

function main() {
  assert.ok(process.env.npm_execpath, "Run through pnpm security:check");
  const result = spawnSync(
    process.execPath,
    [process.env.npm_execpath, "audit", "--json"],
    { encoding: "utf8", maxBuffer: 16 * 1024 * 1024, timeout: 120_000 },
  );
  assert.ifError(result.error);
  assert.ok(result.status === 0 || result.status === 1, "Audit command failed");
  const audit = JSON.parse(result.stdout);
  assert.ok(
    audit.metadata?.vulnerabilities && audit.advisories,
    "Audit response missing evidence",
  );
  const advisories = Object.values(audit.advisories);
  const worker = process.argv.includes("--admin-mail-tooling");
  const assessment = worker
    ? assessAdminMailAdvisories(advisories)
    : assessDependencyAdvisories(advisories);
  if (!worker)
    assert.match(
      readFileSync(new URL("../pnpm-workspace.yaml", import.meta.url), "utf8"),
      /braces@3\.0\.3: patches\/braces@3\.0\.3\.patch/,
    );
  console.log(
    JSON.stringify({
      result: "PASS",
      rawAdvisories: advisories.length,
      ...assessment,
      unmitigatedAdvisories: 0,
    }),
  );
}

if (
  process.argv[1] &&
  existsSync(process.argv[1]) &&
  realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)
)
  main();
