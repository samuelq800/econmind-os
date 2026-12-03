import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import PolicyDeskPage from "@/app/simulation/world/policy-desk/page";
import { PolicyDesk } from "@/components/season1/policy-desk";

describe("Season 1 policy desk's practice and official controls", () => {
  it("shows the local-only warning and authorized-seat route before all simulated actions", () => {
    const html = renderToStaticMarkup(createElement(PolicyDeskPage));
    expect(html).toContain("不扣赛季资金、不改变世界状态，也不会生成正式回执");
    expect(html).toMatch(/href="\/season1\/my-team\/?#world-office"/);
    expect(html.indexOf("仅本地推演")).toBeLessThan(html.indexOf("政策树"));
    expect(html).toMatch(
      /<button[^>]+disabled[^>]*>试投 \d+ 个推演点<\/button>/,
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
          "返回岗位办理正式指令 →",
        ),
      }),
    );
    expect(html).toContain(
      '<button type="button">返回岗位办理正式指令 →</button>',
    );
    expect(html).toContain("方案仅保存在当前标签页，不会转成正式指令");
  });
});
