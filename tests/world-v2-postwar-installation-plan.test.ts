import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import {
  loadPostwarExpandedProposalPolicy,
  // @ts-expect-error local executable installer has no generated declarations
} from "../scripts/world-v2-postwar-proposal-candidate.mjs";
import {
  loadPostwarFreshInstallationPlan,
  installPostwarFreshDatabase,
  // @ts-expect-error local executable installer has no generated declarations
} from "../scripts/world-v2-postwar-installation-plan.mjs";

const sourceRoot = process.env.POSTWAR_PROPOSAL_METADATA_SOURCE;
const sourceTest = sourceRoot ? it : it.skip;
const plan = (includeOfflineSourcePolicy = false) =>
  loadPostwarFreshInstallationPlan({
    sourceRoot,
    candidateSha: execFileSync(
      "git",
      ["-C", sourceRoot!, "rev-parse", "HEAD"],
      { encoding: "utf8" },
    ).trim(),
    includeOfflineSourcePolicy,
  });

describe("canonical postwar fresh installation", () => {
  it("retains exact historical replacements before the guarded Social successors", async () => {
    const { policy } = await loadPostwarExpandedProposalPolicy();
    const ids = policy.proposals.map((p: { id: string }) => p.id);
    const chain = [
      "postwar-paged-current-projection",
      "postwar-budget-frame-state-hash-once",
      "postwar-mixed-industry-current-effects",
      "postwar-pending-programme-target-prefix",
      "postwar-social-application-prefix",
    ];
    for (let i = 1; i < chain.length; i++)
      expect(ids.indexOf(chain[i])).toBeGreaterThan(ids.indexOf(chain[i - 1]));
    const bundle = policy.proposals.find(
      (p: { id: string }) => p.id === "postwar-office-current-bundle",
    );
    expect(bundle.fixedSourceSha256).toBe(
      "9716d52103a5c63200036ccc5b5da9c912ac2f3ba5bbf6b17d5e33b597e92955",
    );
    expect(
      bundle.functionContracts.filter(
        (c: { executeRoles: string[] }) => c.executeRoles.length,
      ),
    ).toHaveLength(1);
    expect(policy.installationAllowed).toBe(false);
  });

  sourceTest(
    "covers all selected proposals and explicitly distinguishes the offline profile",
    async () => {
      const ordinary = await plan();
      const offline = await plan(true);
      expect(ordinary.baselineSteps).toHaveLength(23);
      for (const profile of [ordinary, offline]) {
        const ids = profile.proposalSteps.map(
          (step: { id: string }) => step.id,
        );
        expect(ids.slice(-2)).toEqual([
          "postwar-office-seat-absence-proof",
          "postwar-office-seat-absence-pins",
        ]);
        expect(ids).toContain("postwar-office-seat-admission-once");
      }
      expect(ordinary.proposalSteps).toHaveLength(93);
      expect(offline.proposalSteps).toHaveLength(94);
      expect(ordinary.exclusions.map((p: { id: string }) => p.id)).toEqual([
        "postwar-runtime-source-read-policy",
        "isolated-world-clock",
        "postwar-test-only-finite-clock-observation",
      ]);
      expect(offline.contracts).toHaveLength(168);
      expect(offline.clockIncluded).toBe(false);
    },
  );

  sourceTest(
    "rejects existing world state before executing any installation",
    async () => {
      let queries = 0;
      await expect(
        installPostwarFreshDatabase({
          plan: await plan(),
          database: {
            query: async () => {
              queries++;
              return {
                rows: [
                  {
                    database_name: "econmind_install_test",
                    server_version: 160015,
                    world_exists: true,
                  },
                ],
              };
            },
          },
          receipt: async () => {
            throw Error("must not emit step");
          },
        }),
      ).rejects.toThrow("EMPTY_ISOLATED_POSTGRES_DATABASE_REQUIRED");
      expect(queries).toBe(1);
    },
  );

  sourceTest(
    "stops on a failed statement, retains prior receipts and never retries",
    async () => {
      let queries = 0;
      const records: Array<{ status: string }> = [];
      await expect(
        installPostwarFreshDatabase({
          plan: await plan(),
          database: {
            query: async () => {
              queries++;
              if (queries === 1)
                return {
                  rows: [
                    {
                      database_name: "econmind_install_test",
                      server_version: 160015,
                      world_exists: false,
                    },
                  ],
                };
              if (queries === 3)
                throw Error("controlled connection result unknown");
              return { rows: [] };
            },
          },
          receipt: async (record: { status: string }) => {
            records.push(record);
          },
        }),
      ).rejects.toThrow("controlled connection result unknown");
      expect(queries).toBe(3);
      expect(records.map((r) => r.status)).toEqual([
        "BEGIN",
        "COMMITTED",
        "BEGIN",
        "FAILED_STOP_RESULT_MAY_BE_UNKNOWN",
      ]);
    },
  );

  sourceTest(
    "records immutable baseline source and stops if a committed receipt cannot be saved",
    async () => {
      const selected = await plan();
      let queries = 0;
      let sql = "";
      await expect(
        installPostwarFreshDatabase({
          plan: selected,
          database: {
            query: async (text: string) => {
              queries++;
              if (queries === 1)
                return {
                  rows: [
                    {
                      database_name: "econmind_install_test",
                      server_version: 160015,
                      world_exists: false,
                    },
                  ],
                };
              sql = text;
              return { rows: [] };
            },
          },
          receipt: async (record: { status: string }) => {
            if (record.status === "COMMITTED") throw Error("disk unavailable");
          },
        }),
      ).rejects.toThrow("COMMITTED_RECEIPT_SAVE_FAILED_DO_NOT_REPLAY");
      expect(queries).toBe(2);
      expect(sql).toContain("'43739ceb38c167c44e806361930b7603360647c3'");
      expect(sql).toContain("insert into world_v2.schema_release");
    },
  );

  sourceTest(
    "requires the separately provisioned restricted offline group",
    async () => {
      let queries = 0;
      await expect(
        installPostwarFreshDatabase({
          plan: await plan(true),
          database: {
            query: async () => {
              queries++;
              return {
                rows:
                  queries === 1
                    ? [
                        {
                          database_name: "econmind_install_test",
                          server_version: 160015,
                          world_exists: false,
                        },
                      ]
                    : [
                        {
                          rolcanlogin: true,
                          rolsuper: false,
                          rolbypassrls: false,
                          rolcreatedb: false,
                          rolcreaterole: false,
                          rolreplication: false,
                        },
                      ],
              };
            },
          },
          receipt: async () => {
            throw Error("must not install");
          },
        }),
      ).rejects.toThrow("EXISTING_RESTRICTED_OFFLINE_NOLOGIN_GROUP_REQUIRED");
      expect(queries).toBe(2);
    },
  );
});
