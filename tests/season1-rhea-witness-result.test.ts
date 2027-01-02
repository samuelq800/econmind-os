/** TEST_ONLY. The fixed witness reply and prior reference were read separately
 * from a disposable World #441 run with the local player-view assertions.
 * These records do not grant access and are never imported by the component. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Season1RheaWitnessResult } from "@/components/season1/season1-rhea-witness-result";
import {
  currentRheaWitness,
  type RheaWitnessRead,
  type RheaWitnessReference,
} from "@/lib/season1/rhea-witness-view";
import fixture from "./fixtures/rhea-witness-isolated.json";

const { approved, response, expired } = fixture;
const read = (reply: unknown = response, generation = 5) => ({
  generation,
  reply,
});
const ui = (
  entry: RheaWitnessRead | null,
  reference: RheaWitnessReference | null = approved,
  generation = 5,
) =>
  renderToStaticMarkup(
    createElement(Season1RheaWitnessResult, {
      read: entry,
      reference,
      generation,
    }),
  );
function held(html: string) {
  expect(html).toContain("当前无可展示的独立核对结果");
  expect(html).not.toMatch(
    /<table|<details|<dd|sha256:|COMMAND_|TEST_ONLY|political_capital|11\.5/u,
  );
}
function revised(fields: Record<string, unknown>) {
  return read({ ...response, result: { ...response.result, ...fields } });
}
describe("Rhea independent economic result presentation", () => {
  it("preserves seven original rows and source fields from the observed reply", () => {
    const v = currentRheaWitness(approved, 5, read());
    expect(
      v?.metrics.map((m) => [m.key, m.unit, m.before, m.delta, m.after]),
    ).toEqual(
      response.result.metrics.map((m) => [
        m.key,
        m.unit,
        m.before,
        m.delta,
        m.after,
      ]),
    );
    const html = ui(read());
    expect(html.match(/<td>/g)).toHaveLength(21);
    expect(html.match(/<th scope="row">/g)).toHaveLength(7);
    for (const value of [
      approved.worldId,
      approved.commandId,
      approved.commandFingerprint,
      approved.decisionRef,
      response.result.eventId,
      response.result.eventFingerprint,
    ])
      expect(html).toContain(value);
    expect(html).toContain("0 → 1");
    expect(html).toContain("本笔金融过账 0 笔，库存过账 0 笔");
    expect(html).not.toMatch(/<button|<form|<input|<a |<script/u);
  });
  it("removes the old observation while refreshing and after the recorded expiry", () => {
    expect(ui(read())).toContain("<table");
    held(ui(null));
    held(ui(read(), approved, 6));
    held(ui(read(expired, 6), approved, 6));
    held(ui(read(), null));
  });
  it.each([NaN, Infinity, -1, 1.5, Number.MAX_SAFE_INTEGER + 1])(
    "discards invalid generation %s",
    (generation) => {
      held(ui(read(response, generation), approved, generation));
    },
  );
  it.each(["HOLD", "FORBIDDEN", "UNKNOWN", ""])(
    "does not retain an old payload with status %s",
    (status) => {
      held(ui(read({ status, result: response.result })));
      held(ui(read({ status })));
    },
  );
  it("does not import the player projection or accept a launch receipt", () => {
    held(ui(read({ status: "started", receipt: { id: "other" } })));
    held(
      ui(
        read({
          status: "OBSERVED",
          result: { schemaVersion: "office-decision-results-v1" },
        }),
      ),
    );
    held(ui(read({ ...response, other: 0 })));
  });
  it.each([
    "decisionRef",
    "worldId",
    "commandId",
    "commandFingerprint",
    "beforeVersion",
    "beforeSequence",
    "simTime",
  ] as const)("rejects a changed review reference %s", (field) => {
    const mismatch = {
      ...approved,
      [field]:
        field === "commandFingerprint" ? "sha256:" + "0".repeat(64) : "2",
    };
    held(ui(read(), mismatch));
  });
  it.each([
    ["schemaVersion", "season1-pilot-economic-witness-v2"],
    ["classification", "CURRENT_BALANCE"],
    ["countryId", "COUNTRY_69"],
    ["eventSequence", "2"],
    ["worldVersionAfter", "0"],
    ["eventId", ""],
    ["eventFingerprint", "sha256:abcd"],
    ["financialPostingCount", 1],
    ["inventoryPostingCount", 1],
    ["simTime", 16000],
    ["extra", 0],
    ["metrics", null],
    ["metrics", response.result.metrics.slice(0, 6)],
  ] as const)("withholds incompatible %s", (field, value) => {
    held(ui(revised({ [field]: value })));
  });
  it.each([
    ["before", "11.50"],
    ["before", "-0"],
    ["delta", "-2.8"],
    ["delta", "1e+4"],
    ["delta", null],
    ["delta", 2.75],
    ["after", "8.750"],
    ["after", "9".repeat(121)],
    ["extra", false],
    ["key", response.result.metrics[1].key],
    ["unit", "money"],
    ["status", "UNKNOWN"],
  ] as const)("withholds invalid measure field %s", (field, value) => {
    const metrics = structuredClone(response.result.metrics);
    metrics[0] = { ...metrics[0], [field]: value };
    held(ui(revised({ metrics })));
  });
  it("rejects arithmetically consistent rows whose total changes", () => {
    const metrics = structuredClone(response.result.metrics);
    metrics[6] = { ...metrics[6], delta: "1", after: "7.25" };
    held(ui(revised({ metrics })));
  });
  it("preserves decimal text beyond binary floating point precision", () => {
    const metrics = structuredClone(response.result.metrics);
    metrics[0] = {
      ...metrics[0],
      before: "9007199254740993.000000000000000001",
      delta: "-0.000000000000000001",
      after: "9007199254740993",
    };
    metrics[1] = {
      ...metrics[1],
      before: "0",
      delta: "0.000000000000000001",
      after: "0.000000000000000001",
    };
    const html = ui(revised({ metrics }));
    expect(html).toContain("9007199254740993.000000000000000001");
    expect(html).toContain("-0.000000000000000001");
  });
  it("links the next sequence without rounding long integer versions", () => {
    const p = {
      ...approved,
      beforeSequence: "9007199254740992",
      beforeVersion: "9007199254740993",
    };
    const entry = revised({
      worldVersionBefore: p.beforeVersion,
      worldVersionAfter: "9007199254740994",
      eventSequence: "9007199254740993",
    });
    expect(ui(entry, p)).toContain("9007199254740993 → 9007199254740994");
    held(ui(entry, { ...p, beforeSequence: "9007199254740993" }));
    held(ui(entry, { ...p, beforeSequence: "9223372036854775808" }));
  });
  it("rejects an apparent allocation with no movement", () => {
    const metrics = response.result.metrics.map((m) => ({
      ...m,
      after: m.before,
      delta: "0",
    }));
    held(ui(revised({ metrics })));
  });
  it("rejects one debit split between multiple destinations", () => {
    const metrics = structuredClone(response.result.metrics);
    metrics[1] = { ...metrics[1], delta: "1.75", after: "8" };
    metrics[2] = { ...metrics[2], delta: "1", after: "5" };
    held(ui(revised({ metrics })));
  });
  it("rejects multiple sources feeding a single destination", () => {
    const metrics = structuredClone(response.result.metrics);
    metrics[0] = { ...metrics[0], delta: "-1.75", after: "9.75" };
    metrics[2] = { ...metrics[2], delta: "-1", after: "3" };
    held(ui(revised({ metrics })));
  });
  it("accepts one exact transfer between a different pair of buckets", () => {
    const metrics = response.result.metrics.map((m) => ({
      ...m,
      after: m.before,
      delta: "0",
    }));
    metrics[5] = { ...metrics[5], delta: "-2", after: "0" };
    metrics[6] = { ...metrics[6], delta: "2", after: "8.25" };
    const html = ui(revised({ metrics }));
    expect(html).toContain("<td>-2</td>");
    expect(html).toContain("<td>8.25</td>");
  });
});
