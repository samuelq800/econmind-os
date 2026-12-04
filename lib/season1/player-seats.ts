// The World service authenticates the caller and resolves current assignments.
// Only the country display ID and office slug belong in a navigation URL.
const officeLabels = {
  CAPTAIN: "Captain",
  CENTRAL_BANK: "Central Bank",
  FINANCE: "Finance & Economy",
  TRADE: "Trade",
  INDUSTRY: "Industry",
  SOCIAL: "Labour & Social Development",
} as const;

export type PlayerSeat = {
  worldId: string;
  label: string;
  href: string;
  countryDisplayId: string;
  countryId: string;
  officeId: string;
};
/** The game reorders its two query fields and uses a fragment for in-page navigation. */
export function matchesPlayerSeatLocation(actual: URL, expected: URL): boolean {
  return (
    actual.origin === expected.origin &&
    actual.pathname === expected.pathname &&
    !actual.username &&
    !actual.password &&
    actual.searchParams.size === 2 &&
    actual.searchParams.get("country") ===
      expected.searchParams.get("country") &&
    actual.searchParams.get("role") === expected.searchParams.get("role")
  );
}

// A generic My Team deep link has no office selector. Never guess between seats.
export function selectPlayerSeat(
  seats: readonly PlayerSeat[], selection: string | null | undefined, autoOpen: boolean,
): PlayerSeat | undefined {
  if (selection === undefined && autoOpen && seats.length === 1) return seats[0];
  return seats.find((seat) => seat.href === selection);
}

export interface SeatDirectory {
  seats: PlayerSeat[];
  receipt: unknown;
}
export interface PlayerAuth {
  currentSession(): {
    subject: string;
    sessionRef: string;
    expiresAtEpochSeconds: number;
  } | null;
  getAccessToken(): Promise<string | null>;
  subscribe(listener: () => void): () => void;
}

function record(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    throw new Error("Invalid World seat response.");
  return value as Record<string, unknown>;
}

export async function readPlayerSeats(
  subject: string,
  accessToken: string,
  signal: AbortSignal,
): Promise<SeatDirectory> {
  const requestId = crypto.randomUUID();
  const response = await fetch("/v1/current-seat", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ schemaVersion: "world-current-seat-v1", requestId }),
    cache: "no-store",
    redirect: "error",
    credentials: "omit",
    signal,
  });
  const result = record(await response.json());
  if (
    result.schemaVersion !== "world-current-seat-v1" ||
    result.requestId !== requestId
  )
    throw new Error("Invalid World seat response.");
  if (
    response.status === 403 &&
    result.ok === false &&
    record(result.error).code === "CURRENT_SEAT_REQUIRED"
  )
    return { seats: [], receipt: result };
  if (!response.ok || result.ok !== true)
    throw new Error("Unable to load World seats.");
  if (
    record(result.session).authSubjectId !== subject ||
    !Array.isArray(result.bindings) ||
    !result.bindings.length
  )
    throw new Error("Invalid World seat response.");

  const worldId = record(result.world).worldId;
  if (typeof worldId !== "string" || !worldId)
    throw new Error("Invalid World seat response.");
  const basePath = process.env.NEXT_PUBLIC_WORLD_PLAYER_BASE_PATH ?? "";
  if (basePath !== "" && basePath !== "/world-player")
    throw new Error("Invalid World player asset path.");
  const seats = result.bindings.map((item: unknown) => {
    const binding = record(item);
    const identity = record(binding.identity);
    if (
      binding.source !== "SERVER_VERIFIED_READ_BINDING" ||
      binding.capability !== "READ_AUTHORIZED_PROJECTION_AND_FINAL" ||
      binding.seatState !== "ACTIVE" ||
      identity.authSubjectId !== subject ||
      identity.worldId !== worldId ||
      identity.classification !== "OFFICE_PRIVATE" ||
      typeof identity.countryId !== "string" ||
      typeof identity.officeId !== "string" ||
      !Object.hasOwn(officeLabels, identity.officeId)
    )
      throw new Error("Invalid World seat binding.");
    const country = /^COUNTRY_(0[1-9]|[1-6][0-9]|70)$/.exec(
      identity.countryId,
    )?.[1];
    if (!country) throw new Error("Unknown World country.");
    const office = identity.officeId as keyof typeof officeLabels;
    return {
      worldId,
      countryDisplayId: country,
      countryId: identity.countryId,
      officeId: office,
      label: `C${country} · ${officeLabels[office]}`,
      href: `${basePath}/season1-immersive/index.html?country=${country}&role=${office.toLowerCase()}`,
    };
  });
  return { seats, receipt: result };
}
