import { requireSupabaseBrowserClient, throwIfSupabaseError } from "./client";

export type WorldEntryState = "preparing" | "open" | "paused";
export type WorldEntryControl = {
  state: WorldEntryState;
  revision: number;
  changedAt: string;
};

export function readWorldEntryControl(value: unknown): WorldEntryControl {
  if (!value || typeof value !== "object") throw new Error("World entry status is unavailable.");
  const { state, revision, changedAt } = value as Record<string, unknown>;
  if (
    (state !== "preparing" && state !== "open" && state !== "paused") ||
    typeof revision !== "number" || !Number.isSafeInteger(revision) || revision < 0 ||
    typeof changedAt !== "string" || !Number.isFinite(Date.parse(changedAt))
  ) throw new Error("World entry status is unavailable.");
  return { state, revision, changedAt };
}

export async function getWorldEntryControl() {
  const { data, error } = await requireSupabaseBrowserClient()
    .rpc("get_season1_world_entry_control")
    .abortSignal(AbortSignal.timeout(5_000));
  throwIfSupabaseError(error);
  return readWorldEntryControl(data);
}

export async function setWorldEntryControl(state: Exclude<WorldEntryState, "preparing">, expectedRevision: number) {
  const { data, error } = await requireSupabaseBrowserClient().rpc("set_season1_world_entry_control", {
    p_state: state,
    p_expected_revision: expectedRevision,
  }).abortSignal(AbortSignal.timeout(8_000));
  throwIfSupabaseError(error);
  return readWorldEntryControl(data);
}
