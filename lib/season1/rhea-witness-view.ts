/**
 * Display contract for the World #439 bounded Rhea witness.
 * No request, credentials, permission check or grant lives in this module.
 * The reviewed command reference must be independent of the reply. The parent
 * must clear the current read whenever its authorized session or scope ends.
 */
export type RheaWitnessReference = Readonly<{
  decisionRef: string;
  worldId: string;
  commandId: string;
  commandFingerprint: string;
  beforeVersion: string;
  beforeSequence: string;
  simTime: string;
}>;

export type RheaWitnessRead = Readonly<{
  generation: number;
  reply: unknown;
}>;

const labels = [
  ["FISCAL_REFORM", "财政改革"],
  ["INDUSTRIAL_STRATEGY", "产业战略"],
  ["TRADE_NEGOTIATIONS", "贸易谈判"],
  ["SOCIAL_REFORM_PROTECTION", "社会改革与保障"],
  ["STRATEGIC_PROJECT_SUPPORT", "战略项目支持"],
  ["CRISIS_RESPONSE", "危机应对"],
  ["UNALLOCATED_CRISIS_RESERVE", "未分配危机储备"],
] as const;

const referenceFields = [
  "decisionRef",
  "worldId",
  "commandId",
  "commandFingerprint",
  "beforeVersion",
  "beforeSequence",
  "simTime",
];
const resultFields = [
  "schemaVersion",
  "classification",
  "decisionRef",
  "worldId",
  "countryId",
  "commandId",
  "commandFingerprint",
  "eventId",
  "eventFingerprint",
  "eventSequence",
  "worldVersionBefore",
  "worldVersionAfter",
  "simTime",
  "metrics",
  "financialPostingCount",
  "inventoryPostingCount",
];
const metricFields = ["key", "unit", "status", "before", "delta", "after"];

function exact(
  x: unknown,
  fields: readonly string[],
): x is Record<string, unknown> {
  return (
    typeof x === "object" &&
    x !== null &&
    !Array.isArray(x) &&
    Object.keys(x).length === fields.length &&
    fields.every((key) => Object.hasOwn(x, key))
  );
}
function id(x: unknown): x is string {
  return (
    typeof x === "string" &&
    x.length <= 256 &&
    /^[A-Za-z0-9][A-Za-z0-9._:-]*$/u.test(x)
  );
}
function fingerprint(x: unknown): x is string {
  return typeof x === "string" && /^sha256:[0-9a-f]{64}$/u.test(x);
}
function ordinal(x: unknown): x is string {
  return (
    typeof x === "string" &&
    /^(0|[1-9][0-9]{0,18})$/u.test(x) &&
    BigInt(x) <= BigInt("9223372036854775807")
  );
}

// Match the World bounded decimal representation. Use integer coefficients
// only for wire consistency; display the original strings without rounding.
function coefficient(x: string): bigint | null {
  if (
    x.length > 122 ||
    x === "-0" ||
    !/^-?(?:0|[1-9]\d*)(?:\.\d*[1-9])?$/u.test(x) ||
    x.replace(/[-.]/gu, "").length > 120
  )
    return null;
  const [whole, frac = ""] = x.split(".");
  return BigInt(whole + frac.padEnd(120, "0"));
}

function readMetrics(input: unknown) {
  if (!Array.isArray(input) || input.length !== labels.length) return null;
  let total = BigInt(0);
  let changed = 0;
  const lines = [];
  for (const [index, [name, caption]] of labels.entries()) {
    const row: unknown = input[index];
    if (
      !exact(row, metricFields) ||
      row.key !== "POLITICAL_CAPITAL." + name ||
      row.unit !== "political_capital" ||
      row.status !== "EXACT_CHANGE" ||
      typeof row.before !== "string" ||
      typeof row.delta !== "string" ||
      typeof row.after !== "string"
    )
      return null;
    const before = coefficient(row.before),
      delta = coefficient(row.delta),
      after = coefficient(row.after);
    if (
      before === null ||
      delta === null ||
      after === null ||
      before < BigInt(0) ||
      after < BigInt(0) ||
      before + delta !== after
    )
      return null;
    total += delta;
    if (delta !== BigInt(0)) changed++;
    lines.push({
      caption,
      key: row.key,
      unit: row.unit,
      before: row.before,
      delta: row.delta,
      after: row.after,
    });
  }
  // One allocation moves a positive amount between two distinct buckets.
  // With exact conservation, two non-zero changes have opposite signs.
  return changed === 2 && total === BigInt(0) ? lines : null;
}

/** Do not reuse an earlier observed result during a refresh, hold or rejection. */
export function currentRheaWitness(
  expected: RheaWitnessReference | null,
  generation: number,
  read: RheaWitnessRead | null,
) {
  if (
    !Number.isSafeInteger(generation) ||
    generation < 0 ||
    read?.generation !== generation ||
    !exact(expected, referenceFields) ||
    !id(expected.worldId) ||
    !id(expected.decisionRef) ||
    !id(expected.commandId) ||
    !fingerprint(expected.commandFingerprint) ||
    !ordinal(expected.beforeVersion) ||
    !ordinal(expected.beforeSequence) ||
    !ordinal(expected.simTime)
  )
    return null;
  const reply = read.reply;
  if (!exact(reply, ["status", "result"]) || reply.status !== "OBSERVED")
    return null;
  const r = reply.result;
  if (
    !exact(r, resultFields) ||
    r.schemaVersion !== "season1-pilot-economic-witness-v1" ||
    r.classification !== "PILOT_RESULT_ONLY_NOT_CURRENT_LEDGER_OR_APPROVAL" ||
    r.countryId !== "COUNTRY_70" ||
    r.decisionRef !== expected.decisionRef ||
    r.worldId !== expected.worldId ||
    r.commandId !== expected.commandId ||
    r.commandFingerprint !== expected.commandFingerprint ||
    r.simTime !== expected.simTime ||
    r.worldVersionBefore !== expected.beforeVersion ||
    !id(r.eventId) ||
    !fingerprint(r.eventFingerprint) ||
    !ordinal(r.eventSequence) ||
    !ordinal(r.worldVersionAfter) ||
    BigInt(r.eventSequence) !== BigInt(expected.beforeSequence) + BigInt(1) ||
    BigInt(r.worldVersionAfter) !==
      BigInt(expected.beforeVersion) + BigInt(1) ||
    r.financialPostingCount !== 0 ||
    r.inventoryPostingCount !== 0
  )
    return null;
  const metrics = readMetrics(r.metrics);
  if (!metrics) return null;
  return {
    decisionRef: expected.decisionRef,
    worldId: expected.worldId,
    countryId: r.countryId,
    commandId: expected.commandId,
    commandFingerprint: expected.commandFingerprint,
    eventId: r.eventId,
    eventFingerprint: r.eventFingerprint,
    eventSequence: r.eventSequence,
    before: expected.beforeVersion,
    after: r.worldVersionAfter,
    simTime: expected.simTime,
    financialPostingCount: r.financialPostingCount,
    inventoryPostingCount: r.inventoryPostingCount,
    metrics,
  };
}
