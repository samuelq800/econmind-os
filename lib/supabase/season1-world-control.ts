import { requireSupabaseBrowserClient, throwIfSupabaseError } from "./client";

export type WorldEntryState = "preparing" | "open" | "paused";
export type WorldEntryControl = {
  state: WorldEntryState;
  revision: number;
  changedAt: string;
  isTester: boolean;
  isSeasonEligible?: boolean;
};

export function readWorldEntryControl(value: unknown): WorldEntryControl {
  if (!value || typeof value !== "object") throw new Error("World entry status is unavailable.");
  const { state, revision, changedAt, isTester, isSeasonEligible } = value as Record<string, unknown>;
  if (
    (state !== "preparing" && state !== "open" && state !== "paused") ||
    typeof revision !== "number" || !Number.isSafeInteger(revision) || revision < 0 ||
    typeof changedAt !== "string" || !Number.isFinite(Date.parse(changedAt)) ||
    typeof isTester !== "boolean" ||
    (isSeasonEligible !== undefined && typeof isSeasonEligible !== "boolean")
  ) throw new Error("World entry status is unavailable.");
  return { state, revision, changedAt, isTester, ...(isSeasonEligible === undefined ? {} : { isSeasonEligible }) };
}

export async function findWorldTester(email: string): Promise<{ userId: string; isTester: boolean } | null> {
  const { data, error } = await requireSupabaseBrowserClient()
    .rpc("find_season1_world_tester", { p_email: email })
    .abortSignal(AbortSignal.timeout(5_000));
  throwIfSupabaseError(error);
  if (data === null) return null;
  if (typeof data?.userId !== "string" || typeof data?.isTester !== "boolean")
    throw new Error("The tester lookup was unavailable.");
  return { userId: data.userId, isTester: data.isTester };
}

export async function setWorldTester(userId: string, allowed: boolean) {
  const { data, error } = await requireSupabaseBrowserClient()
    .rpc("set_season1_world_tester", { p_user_id: userId, p_allowed: allowed })
    .abortSignal(AbortSignal.timeout(8_000));
  throwIfSupabaseError(error);
  if (data !== allowed) throw new Error("The tester update could not be confirmed.");
  return allowed;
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
