import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import PolicyDeskPage from "@/app/simulation/world/policy-desk/page";
import { PolicyDesk } from "@/components/season1/policy-desk";

describe("Season 1 policy desk's practice and official controls", () => {
  it("shows the local-only warning and authorized-seat route before all simulated actions", () => {
    const html = renderToStaticMarkup(createElement(PolicyDeskPage));
    expect(html).toContain(
      "Practice uses no season funds, changes no World state and produces no official receipts.",
    );
    expect(html).toMatch(/<section lang="en"[^>]*aria-label="Policy Desk"/);
    expect(html).toContain("<h1>Policy Desk</h1>");
    expect(html).not.toMatch(/\p{Script=Han}/u);
    expect(html).toMatch(/href="\/season1\/my-team\/?#world-office"/);
    expect(html.indexOf("Practice mode")).toBeLessThan(
      html.indexOf("Policy tree"),
    );
    expect(html).toMatch(
      /<button[^>]+disabled[^>]*>Spend \d+ points?<\/button>/,
    );
    expect(html).not.toContain("<form");
  });

  it("places the office navigation in a non-submit control separate from investment", () => {
    const html = renderToStaticMarkup(
      createElement(PolicyDesk, {
        storageKey: "fixture",
        officialOfficeLink: createElement(
          "button",
          { type: "button" },
          "Open Official Office →",
        ),
      }),
    );
    expect(html).toContain(
      '<button type="button">Open Official Office →</button>',
    );
    expect(html).toContain(
      "Your plan is saved in this tab only. Submit official orders from your office.",
    );
  });
});
