/** Offline comparison of exported receipts. This program never opens a database
 * connection or establishes the origin or permissions of an exported receipt. */
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { season1SimulationSource as frozen } from "./world-v2-season1-490-install-review.mjs";

const dataPath =
  "docs/reports/world-connection/season1-adr21-conversion/review-package/season1-production-simulation.jsonl";
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const sha = /^[a-f0-9]{64}$/u;
const commit = /^[a-f0-9]{40}$/u;
const batchIdPattern = /^[A-Z][A-Z0-9]*(?:[_-][A-Z0-9]+)*$/u;
const bindingNames = [
  "projectRef",
  "registeredNode",
  "buildRef",
  "sourceCommit",
  "targetSha256",
  "manifestSha256",
  "worldReleaseManifestSha256",
  "batchId",
];
const isText = (value) =>
  typeof value === "string" && value.length > 0 && value === value.trim();
const isRecordedTime = (value) =>
  typeof value === "string" &&
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/u.test(value) &&
  Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString().slice(0, 23) === value.slice(0, 23);

export async function readFrozen490Rows(worldRoot) {
  const bytes = await readFile(path.join(worldRoot, dataPath));
  if (hash(bytes) !== frozen.dataSha256)
    throw new Error("SEASON1_490_ACCEPTANCE_WRONG_PACKAGE");
  const records = new Map();
  const countries = new Map();
  for (const line of bytes.toString("utf8").slice(0, -1).split("\n")) {
    const row = JSON.parse(line);
    if (
      row.recordId !== row.countryId + ":" + row.category ||
      records.has(row.recordId)
    )
      throw new Error("SEASON1_490_ACCEPTANCE_WRONG_PACKAGE");
    records.set(row.recordId, hash(line));
    countries.set(row.countryId, (countries.get(row.countryId) ?? 0) + 1);
  }
  if (
    records.size !== 490 ||
    countries.size !== 70 ||
    [...countries.values()].some((count) => count !== 7)
  )
    throw new Error("SEASON1_490_ACCEPTANCE_WRONG_PACKAGE");
  return records;
}

function chapter(receipt, expectedRows, binding) {
  const failedChecks = [];
  const check = (ok, label) => {
    if (!ok) failedChecks.push(label);
  };
  for (const field of bindingNames)
    check(receipt?.[field] === binding[field], field);
  check(receipt?.operation === "import", "operation");
  check(receipt?.dataSha256 === frozen.dataSha256, "dataSha256");
  check(
    receipt?.worldVersion === "0" &&
      receipt?.eventSequence === "0" &&
      receipt?.admitted === false,
    "worldState",
  );
  check(
    receipt?.receiptStatus === "RECORDED" && isRecordedTime(receipt.writtenAt),
    "writtenAt",
  );

  const records = Array.isArray(receipt?.records) ? receipt.records : [];
  const actual = new Map();
  const duplicateKeys = new Set();
  const unexpectedKeys = new Set();
  let malformed = 0;
  for (const pair of records) {
    if (
      !Array.isArray(pair) ||
      pair.length !== 2 ||
      !isText(pair[0]) ||
      !sha.test(typeof pair[1] === "string" ? pair[1] : "")
    ) {
      malformed++;
      continue;
    }
    const [key, digest] = pair;
    if (!expectedRows.has(key)) unexpectedKeys.add(key);
    if (actual.has(key)) duplicateKeys.add(key);
    else actual.set(key, digest);
  }
  const rows = [...expectedRows].map(([recordId, expectedSha256]) => {
    const observedSha256 = actual.get(recordId) ?? null;
    const status = duplicateKeys.has(recordId)
      ? "DUPLICATE"
      : observedSha256 === null
        ? "MISSING"
        : observedSha256 === expectedSha256
          ? "MATCH"
          : "MISMATCH";
    return { recordId, expectedSha256, observedSha256, status };
  });
  const counts = {
    expected: expectedRows.size,
    observed: records.length,
    matched: rows.filter(({ status }) => status === "MATCH").length,
    missing: rows.filter(({ status }) => status === "MISSING").length,
    duplicateKeys: duplicateKeys.size,
    mismatched: rows.filter(({ status }) => status === "MISMATCH").length,
    unexpectedKeys: unexpectedKeys.size,
    malformed,
  };
  return {
    ...counts,
    failedChecks,
    rows,
    exact:
      counts.matched === 490 &&
      counts.observed === 490 &&
      failedChecks.length === 0,
  };
}

export function compare490BatchEvidence({
  expectedRows,
  binding,
  receipt,
  replay,
}) {
  if (
    expectedRows.size !== 490 ||
    binding?.projectRef !== frozen.projectRef ||
    !isText(binding.registeredNode) ||
    !isText(binding.buildRef) ||
    !isText(binding.sourceCommit) ||
    !commit.test(binding.sourceCommit) ||
    !isText(binding.batchId) ||
    !batchIdPattern.test(binding.batchId) ||
    !["targetSha256", "manifestSha256", "worldReleaseManifestSha256"].every(
      (field) => isText(binding[field]) && sha.test(binding[field]),
    )
  )
    throw new Error("SEASON1_490_ACCEPTANCE_BINDING_REQUIRED");
  const before = chapter(receipt, expectedRows, binding);
  const after = chapter(replay, expectedRows, binding);
  const replayPreserved =
    after.exact &&
    replay.disposition === "ALREADY_IMPORTED" &&
    replay.writtenAt === receipt?.writtenAt;
  const consistent =
    before.exact &&
    ["IMPORTED", "ALREADY_IMPORTED", "BATCH_CONFIRMED_BY_READBACK"].includes(
      receipt.disposition,
    ) &&
    replayPreserved;
  return {
    status: consistent
      ? "EXPORTED_RECEIPTS_CONSISTENT"
      : "INCOMPLETE_OR_MISMATCHED",
    sourceAuthentication: "NOT_VERIFIED_OFFLINE",
    unchangedOutsideBatch: "NOT_VERIFIED_OFFLINE",
    seatsAndClockState: "NOT_VERIFIED_OFFLINE",
    binding: Object.fromEntries(
      bindingNames.map((field) => [field, binding[field]]),
    ),
    writtenAt: isRecordedTime(receipt?.writtenAt) ? receipt.writtenAt : null,
    replayPreserved,
    before,
    after,
  };
}

if (
  process.argv[1] &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url
) {
  const [worldRoot, bindingFile, receiptFile, replayFile] =
    process.argv.slice(2);
  if (process.argv.length !== 6 || !path.isAbsolute(worldRoot ?? ""))
    throw new Error(
      "USAGE: season1-490-batch-evidence.mjs ABSOLUTE_WORLD_ROOT BINDING RECEIPT REPLAY",
    );
  const json = async (file) => JSON.parse(await readFile(file, "utf8"));
  const [expectedRows, binding, receipt, replay] = await Promise.all([
    readFrozen490Rows(worldRoot),
    json(bindingFile),
    json(receiptFile),
    json(replayFile),
  ]);
  const report = compare490BatchEvidence({
    expectedRows,
    binding,
    receipt,
    replay,
  });
  console.log(JSON.stringify(report, null, 2));
  if (report.status !== "EXPORTED_RECEIPTS_CONSISTENT") process.exitCode = 1;
}
