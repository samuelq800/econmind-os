import { requireSupabaseBrowserClient, throwIfSupabaseError } from "./client";

export type AdminRole = "supreme" | "administrator" | "observer";
export type Account = {
  id: string;
  name: string | null;
  email: string | null;
  school: string | null;
};
export type Participant = Account & {
  accountStatus: string;
  status: string;
  teamId: string | null;
  teamRole: string | null;
  ready: boolean;
  eligible: boolean;
  tester: boolean;
  country: string | null;
  offices: string[];
};
export type Team = {
  id: string;
  name: string;
  description: string;
  focus: string;
  school: string | null;
  capacity: number;
  memberCount: number;
  readyCount: number;
  pendingCount: number;
  status: string;
  recruiting: boolean;
  locked: boolean;
  recruitment: string;
  style: string;
  language: string;
  captainId: string;
  createdAt: string;
  country: string | null;
  preference: string | null;
};
export type Allocation = {
  code: string;
  teamId: string;
  locked: boolean;
  method: string;
  confirmedAt: string;
};
export type Nomination = {
  code: string;
  office: string;
  userId: string;
  teamId: string;
  valid: boolean;
};
export type Permission = {
  id: string;
  name: string | null;
  role: AdminRole;
  accountStatus: string;
  platformAuthority: boolean;
};
export type Application = {
  id: string;
  teamId: string;
  userId: string;
  status: string;
  createdAt: string;
};
export type SeasonSettings = {
  id: string;
  name: string;
  phase: string;
  lobbyOpensAt: string;
  registrationOpen: boolean;
  maximumTeamSize: number;
  minimumTeamSize: number;
  simulationLocked: boolean;
  registrationStartsAt: string | null;
  registrationEndsAt: string | null;
  countryStartsAt: string | null;
  countryEndsAt: string | null;
};
export type Administration = {
  role: AdminRole;
  readAt: string;
  season: SeasonSettings;
  entry: {
    state: "preparing" | "open" | "paused";
    revision: number;
    changedAt: string;
  } | null;
  runtime: {
    worldId: string;
    checkedAt: string;
    databaseConnected: boolean;
    openingVerified: boolean;
    runtimeAuthorized: boolean;
  } | null;
  participants: Participant[];
  teams: Team[];
  applications: Application[];
  countries: Allocation[];
  seats: Nomination[];
  permissions: Permission[];
};
export type Change = { action: string } & Record<string, string>;
export type ChangeRow = {
  row: number;
  action: string;
  user: string | null;
  team: string | null;
  country: string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
};
export type BatchResult =
  | {
      ok: true;
      preview: boolean;
      expected?: string;
      rows: ChangeRow[];
      replayed?: boolean;
    }
  | { ok: false; error: string; row: number | null };
export type AuditRow = {
  id: number;
  actor_id: string | null;
  actor_name: string | null;
  created_at: string;
  action: string;
  subject: string;
  user_id: string | null;
  team_id: string | null;
  country_code: string | null;
  before_state: Record<string, unknown> | null;
  after_state: Record<string, unknown> | null;
  result: "applied" | "rejected";
  failure_reason: string | null;
  batch_id: string | null;
};

async function rpc<T>(
  name: string,
  input?: Record<string, unknown>,
  timeout = 10000,
): Promise<T> {
  const { data, error } = await requireSupabaseBrowserClient()
    .rpc(name, input)
    .abortSignal(AbortSignal.timeout(timeout));
  throwIfSupabaseError(error);
  return data as T;
}

export function getWorldAdministrationRole() {
  return rpc<AdminRole | null>("get_season1_world_administration_role");
}

export async function getWorldAdministration() {
  const data = await rpc<Administration>("get_season1_world_administration");
  if (
    !data?.season?.id ||
    !["supreme", "administrator", "observer"].includes(data.role) ||
    !Array.isArray(data.teams) ||
    !Array.isArray(data.participants) ||
    !Array.isArray(data.seats) ||
    !Array.isArray(data.countries) ||
    !Array.isArray(data.permissions) ||
    !Array.isArray(data.applications)
  )
    throw new Error("The Season 1 administration record is incomplete.");
  return data;
}

export function searchWorldAccounts(query: string) {
  return rpc<Account[]>("search_season1_world_administration_accounts", {
    p_query: query,
  });
}

export function changeWorldAdministration(
  changes: Change[],
  batch: string,
  expected?: string,
) {
  return rpc<BatchResult>(
    "apply_season1_world_administration",
    {
      p_changes: changes,
      p_batch: batch,
      p_expected: expected ?? null,
      p_preview: expected === undefined,
    },
    16000,
  );
}

export function getWorldAdministrationAudit(query: {
  before?: number;
  search?: string;
  action?: string;
  from?: string;
  to?: string;
}) {
  return rpc<AuditRow[]>("get_season1_world_administration_audit", {
    p_before: query.before ?? null,
    p_search: query.search ?? "",
    p_action: query.action || null,
    p_from: query.from || null,
    p_to: query.to || null,
  });
}
