import { describe, expect, it } from "vitest";
import { pageAccessForPath } from "@/lib/platform/access-control";
import {
  parseWorldAdministrationCsv,
  worldAdministrationCsv,
} from "@/lib/season1/world-administration-csv";
import registry from "@/lib/season1/world-administration-registry.json";
import catalog from "@/lib/season1/country-catalog.json";
import { readWorldEntryControl } from "@/lib/supabase/season1-world-control";

describe("World administration boundaries", () => {
  it("admits individual accounts and delegates scoped authorization to the management RPC", () => {
    expect(pageAccessForPath("/admin/world/").audience).toBe("account");
    expect(pageAccessForPath("/admin/world/").platformRoles).toBeUndefined();
  });

  it("covers the canonical 70 countries and six specific office definitions", () => {
    expect(registry.countries).toHaveLength(70);
    expect(
      registry.countries.map(({ code, name }) => ({ code, name })),
    ).toEqual(catalog.countries.map(({ code, name }) => ({ code, name })));
    expect(registry.offices.map((office) => office.id)).toEqual([
      "CAPTAIN",
      "CENTRAL_BANK",
      "FINANCE",
      "INDUSTRY",
      "SOCIAL",
      "TRADE",
    ]);
    expect(
      registry.countries.flatMap((country) =>
        registry.offices.map((office) => country.code + "." + office.id),
      ),
    ).toHaveLength(420);
  });

  it("recognizes separate season eligibility without changing the legacy entry shape", () => {
    const old = {
      state: "open",
      revision: 1,
      changedAt: "2026-12-04T00:00:00Z",
      isTester: true,
    };
    expect(readWorldEntryControl(old)).toEqual(old);
    expect(readWorldEntryControl({ ...old, isSeasonEligible: false })).toEqual({
      ...old,
      isSeasonEligible: false,
    });
    expect(() =>
      readWorldEntryControl({ ...old, isSeasonEligible: "false" }),
    ).toThrow();
  });
});

describe("World administration CSV", () => {
  it("reads BOM, CRLF, commas, escaped quotes and embedded line breaks", () => {
    expect(
      parseWorldAdministrationCsv(
        '\uFEFFaction,name,user,description\r\nteam.create,"Team, ""A""",u1,"Line 1\nLine 2"',
      ),
    ).toEqual([
      {
        action: "team.create",
        name: 'Team, "A"',
        user: "u1",
        description: "Line 1\nLine 2",
      },
    ]);
  });

  it("rejects unknown columns, duplicate records, malformed quotes and inconsistent column counts", () => {
    for (const input of [
      "name,user\nExample,u1",
      "action,user\nparticipant.set,u1\nparticipant.set,u1",
      'action,user\n"participant.set,u1',
      "action,user\nparticipant.set",
      "action,user,fake\nparticipant.set,u1,no",
    ])
      expect(() => parseWorldAdministrationCsv(input)).toThrow();
  });

  it("quotes data and neutralizes spreadsheet formulas in exported names", () => {
    expect(
      worldAdministrationCsv([
        ["Name", "Members"],
        ["+1+1", 3],
        ['Team "A"', null],
      ]),
    ).toBe('"Name","Members"\r\n"\'+1+1","3"\r\n"Team ""A""",""');
  });
});
