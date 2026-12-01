import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { MyTeamWorldEntry } from "../components/season1/season1-my-team";

const team = {
  id: "team", name: "Team", code: "code", description: "", capacity: 6,
  status: "open", recruitmentMode: "open", recruitmentLocked: false,
  preferredLanguage: "English", teamStyle: "balanced", captainUserId: "captain",
} as const;
const defaults = {
  loading: false, subject: "player", team, seatsEnabled: true, countryEnabled: true,
  signIn: () => {}, retry: () => {},
};

it.each([
  ["auth pending", { loading: true }, "Checking your team membership"],
  ["signed out", { subject: undefined }, "Sign in to enter World"],
  ["failed team lookup", { team: undefined }, "Retry team lookup"],
  ["confirmed team", {}, "Checking your country assignment"],
  ["office disabled", { seatsEnabled: false }, "Office access is not open"],
  ["country disabled", { countryEnabled: false }, "Checking your assignment"],
  ["both disabled", { seatsEnabled: false, countryEnabled: false }, "Office access is not open"],
] as const)("provides the office return target without recruitment for %s", (_name, changes, status) => {
  const html = renderToStaticMarkup(createElement(MyTeamWorldEntry, { ...defaults, ...changes }));
  expect(html).toContain('id="world-office"');
  expect(html).toContain(status);
  expect(html).not.toContain("#discover");
});

it("offers the team directory to a player with a confirmed empty membership", () => {
  const html = renderToStaticMarkup(createElement(MyTeamWorldEntry, { ...defaults, team: null }));
  expect(html).toMatch(/href="\/season1\/?#discover"/);
  expect(html).toContain("Your World seat");
  expect(html).not.toContain("Your Season 1 country");
});

it("keeps an authenticated player's seat lookup available when membership cannot be checked", () => {
  const html = renderToStaticMarkup(createElement(MyTeamWorldEntry, { ...defaults, team: undefined }));
  expect(html).toContain("Retry team lookup");
  expect(html).toContain("Your World seat");
  expect(html).not.toContain("Your Season 1 country");
  expect(html).not.toContain("#discover");
});

it("withholds both private lookups while there is no authenticated subject", () => {
  const html = renderToStaticMarkup(createElement(MyTeamWorldEntry, { ...defaults, loading: true, subject: undefined }));
  expect(html).not.toContain("Your World seat");
  expect(html).not.toContain("Your Season 1 country");
});
