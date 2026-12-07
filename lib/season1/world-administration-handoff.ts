import type { Administration } from "@/lib/supabase/season1-world-administration";
import registry from "./world-administration-registry.json";

export type OrganizationHandoff = {
  schemaVersion: "season1-os-preparation-v1";
  registryRevision: string;
  seasonId: string;
  worldId: string | null;
  readAt: string;
  runtimeAuthorityGranted: false;
  allocations: { countryId: string; osTeamId: string; locked: boolean }[];
  nominations: {
    countryId: string;
    osTeamId: string;
    officeId: string;
    authSubjectId: string;
    state: "pending_binding" | "needs_review";
  }[];
};

/** A review artifact, never a World command or authorization receipt. */
export function buildOrganizationHandoff(
  data: Administration,
): OrganizationHandoff {
  const byCode = new Map(
    registry.countries.map((country) => [country.code, country.id]),
  );
  const countryId = (code: string) => {
    const id = byCode.get(code);
    if (!id) throw new Error("An allocation uses an unknown country code.");
    return id;
  };
  return {
    schemaVersion: "season1-os-preparation-v1",
    registryRevision: registry.commit,
    seasonId: data.season.id,
    worldId: data.runtime?.worldId ?? null,
    readAt: data.readAt,
    runtimeAuthorityGranted: false,
    allocations: data.countries.map((row) => ({
      countryId: countryId(row.code),
      osTeamId: row.teamId,
      locked: row.locked,
    })),
    nominations: data.seats.map((row) => ({
      countryId: countryId(row.code),
      osTeamId: row.teamId,
      officeId: row.office,
      authSubjectId: row.userId,
      state: row.valid ? "pending_binding" : "needs_review",
    })),
  };
}
