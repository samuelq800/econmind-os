import { requireSupabaseBrowserClient, throwIfSupabaseError } from "./client";

type LaunchPin = {
  worldId: string;
  candidateSha256: string;
  evidenceSha256: string;
  checkedAt: string;
};

type CheckedLaunch = LaunchPin & {
  state: "blocked" | "stale" | "ready" | "recorded";
  databaseConnected: boolean;
  openingVerified: boolean;
  runtimeAuthorized: boolean;
  decidedAt: string | null;
};
export type Season1LaunchStatus = { state: "missing" } | CheckedLaunch;

const isHash = (v: unknown): v is string =>
  typeof v === "string" && /^[a-f0-9]{64}$/.test(v) && !/^0+$/.test(v);
const isTime = (v: unknown): v is string =>
  typeof v === "string" && Number.isFinite(Date.parse(v));

export function readSeason1LaunchStatus(value: unknown): Season1LaunchStatus {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Launch status is unavailable.");
  }
  const v = value as Record<string, unknown>;
  if (v.state === "missing") return { state: "missing" };
  const { state, worldId, candidateSha256, evidenceSha256, checkedAt,
    databaseConnected, openingVerified, runtimeAuthorized, decidedAt } = v;
  if (
    (state !== "blocked" && state !== "stale" && state !== "ready" && state !== "recorded") ||
    typeof worldId !== "string" || !/^[A-Z][A-Z0-9_-]{0,99}$/.test(worldId) ||
    !isHash(candidateSha256) || !isHash(evidenceSha256) || !isTime(checkedAt) ||
    typeof databaseConnected !== "boolean" || typeof openingVerified !== "boolean" ||
    typeof runtimeAuthorized !== "boolean" || (decidedAt !== null && !isTime(decidedAt)) ||
    ((state === "ready" || state === "recorded") && !(databaseConnected && openingVerified && runtimeAuthorized)) ||
    (state === "recorded" && decidedAt === null) || (state === "ready" && decidedAt !== null)
  ) throw new Error("Launch status is unavailable.");
  return { state, worldId, candidateSha256, evidenceSha256, checkedAt,
    databaseConnected, openingVerified, runtimeAuthorized, decidedAt };
}

export async function getSeason1LaunchStatus(): Promise<Season1LaunchStatus> {
  const { data, error } = await requireSupabaseBrowserClient()
    .rpc("get_season1_world_launch_status").abortSignal(AbortSignal.timeout(5_000));
  throwIfSupabaseError(error);
  return readSeason1LaunchStatus(data);
}

export async function recordSeason1LaunchDecision(pin: LaunchPin): Promise<CheckedLaunch> {
  const { data, error } = await requireSupabaseBrowserClient().rpc("record_season1_world_launch_decision", {
    p_world_id: pin.worldId,
    p_candidate_sha256: pin.candidateSha256,
    p_evidence_sha256: pin.evidenceSha256,
    p_checked_at: pin.checkedAt,
  }).abortSignal(AbortSignal.timeout(8_000));
  throwIfSupabaseError(error);
  const saved = readSeason1LaunchStatus(data);
  if (saved.state !== "recorded" || saved.worldId !== pin.worldId ||
    saved.candidateSha256 !== pin.candidateSha256 ||
    saved.evidenceSha256 !== pin.evidenceSha256 || saved.checkedAt !== pin.checkedAt) {
    throw new Error("Launch decision could not be confirmed.");
  }
  return saved;
}
