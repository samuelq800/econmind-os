import { beforeEach, describe, expect, it, vi } from "vitest";

const checks = vi.hoisted(() => ({
  braces: vi.fn(),
  minimatch: vi.fn(() => ({
    legacy: { version: "3.1.5", sha256: "checked-source" },
    modern: { version: "11.0.10" },
  })),
  picomatch: vi.fn(),
}));
vi.mock("../scripts/check-braces-patch.mjs", () => ({
  checkBracesPatch: checks.braces,
}));
vi.mock("../scripts/check-minimatch-safety.mjs", () => ({
  checkMinimatchSafety: checks.minimatch,
}));
vi.mock("../scripts/check-picomatch-patch.mjs", () => ({
  checkPicomatchPatch: checks.picomatch,
}));
import {
  assessAdminMailAdvisories,
  assessDependencyAdvisories,
} from "../scripts/check-dependency-security.mjs";

const callsAtImport = [
  checks.braces.mock.calls.length,
  checks.minimatch.mock.calls.length,
  checks.picomatch.mock.calls.length,
];

const finding = {
  github_advisory_id: "GHSA-fc5q-39xc-vjpf",
  module_name: "picomatch",
  findings: [{ version: "4.0.7", dev: true }],
};

beforeEach(() => vi.clearAllMocks());

describe("merged dependency check entry modes", () => {
  it("imports without invoking installed-package checks or the audit CLI", () => {
    expect(callsAtImport).toEqual([0, 0, 0]);
  });

  it("checks all root patch and source policies before accepting reviewed findings", () => {
    expect(assessDependencyAdvisories([finding]).locallyMitigated).toEqual([
      finding.github_advisory_id,
    ]);
    expect(checks.braces).toHaveBeenCalledOnce();
    expect(checks.minimatch).toHaveBeenCalledOnce();
    expect(checks.picomatch).toHaveBeenCalledWith(["2.3.2", "4.0.7"]);
  });

  it("keeps the admin-mail worker independent of root-only dependency checks", () => {
    expect(assessAdminMailAdvisories([finding]).locallyMitigated).toEqual([
      finding.github_advisory_id,
    ]);
    expect(checks.picomatch).toHaveBeenCalledWith(["4.0.7"]);
    expect(checks.braces).not.toHaveBeenCalled();
    expect(checks.minimatch).not.toHaveBeenCalled();
  });

  it("rejects unknown reports, wrong versions, empty findings and production findings in both modes", () => {
    for (const assess of [
      assessDependencyAdvisories,
      assessAdminMailAdvisories,
    ]) {
      for (const advisory of [
        { ...finding, github_advisory_id: "GHSA-unreviewed" },
        { ...finding, module_name: "other-package" },
        { ...finding, findings: [] },
        { ...finding, findings: [{ version: "4.0.6", dev: true }] },
        { ...finding, findings: [{ version: "4.0.7", dev: false }] },
      ])
        expect(() => assess([advisory])).toThrow();
    }
    expect(() =>
      assessAdminMailAdvisories([
        { ...finding, findings: [{ version: "2.3.2", dev: true }] },
      ]),
    ).toThrow();
    expect(() =>
      assessAdminMailAdvisories([
        {
          ...finding,
          github_advisory_id: "GHSA-vfj7-8cjw-p6xm",
          module_name: "braces",
          findings: [{ version: "3.0.3", dev: true }],
        },
      ]),
    ).toThrow();
    expect(() =>
      assessAdminMailAdvisories([
        {
          ...finding,
          github_advisory_id: "GHSA-g3hv-75wg-m249",
          module_name: "minimatch",
          findings: [{ version: "3.1.5", dev: true }],
        },
      ]),
    ).toThrow();
  });
});
