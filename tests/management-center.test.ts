import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { ManagementCenter } from "@/components/admin/management-center";
import {
  hasRequiredPageRole,
  pageAccessForPath,
} from "@/lib/platform/access-control";
import type { AppRole } from "@/lib/experiments/types";
import type { LeaguePlatformRole } from "@/lib/league/types";

const { account } = vi.hoisted(() => ({ account: vi.fn() }));
vi.mock("@/components/auth/auth-provider", () => ({ useAuth: account }));

const policy = pageAccessForPath("/econmind-os/admin/center/");

function directory(
  role: AppRole,
  platformRole: LeaguePlatformRole,
  id = "test-user",
) {
  account.mockReturnValue({ role, platformRole, user: { id } });
  const html = renderToStaticMarkup(createElement(ManagementCenter));
  const links = Array.from(
    html.matchAll(/href="([^"]+)"/g),
    (match) => match[1],
  );
  return { html, links };
}

describe("Management Center", () => {
  it("requires an individual account with management duties", () => {
    expect(policy.audience).toBe("account");
    expect(hasRequiredPageRole(policy, "student", "user")).toBe(false);
    expect(hasRequiredPageRole(policy, "professor", "team_member")).toBe(false);
    expect(hasRequiredPageRole(policy, "guest", null)).toBe(false);
    expect(hasRequiredPageRole(policy, "teacher", "user")).toBe(true);
    expect(hasRequiredPageRole(policy, "student", "school_leader")).toBe(true);
    expect(hasRequiredPageRole(policy, "student", "platform_admin")).toBe(true);
    account.mockReturnValue({ user: null, viewerAccess: {} });
    expect(renderToStaticMarkup(createElement(ManagementCenter))).toBe("");
  });

  it("shows only relevant publishing and event tools to teachers and school leaders", () => {
    expect(directory("teacher", "user").links).toEqual([
      "/admin/daily-brief",
      "/admin/cases",
      "/admin/live-auction",
    ]);
    const leader = directory("student", "school_leader");
    expect(leader.links).toEqual(["/admin/live-auction"]);
    expect(leader.html).not.toContain("Publishing");
    expect(leader.html).not.toContain("Account access control");
  });

  it("keeps World separate and waits for observer approval before showing sensitive tools", () => {
    const admin = directory("student", "platform_admin");
    expect(admin.links).toEqual([
      "/admin/governance",
      "/admin/viewer-invitations",
      "/learn/research/admin",
      "/competition/admin",
      "/admin/live-auction",
      "/admin/mail",
    ]);
    for (const link of admin.links) {
      expect(readFileSync(`app${link}/page.tsx`, "utf8")).toBeTruthy();
    }
    expect(admin.html).not.toContain("Account access control");
    expect(admin.html).not.toContain("Memorial mode");
    expect(admin.html).not.toContain("Christmas mode");
    const source = readFileSync(
      "components/admin/management-center.tsx",
      "utf8",
    );
    expect(source).toContain('rpc("is_credential_source_observer")');
    expect(source.match(/visible: observer/g)).toHaveLength(3);
  });

  it("combines roles without duplicating tools and restricts designated account actions", () => {
    const id = "ffc87a95-f535-4781-9c2d-c2fac962ea9e";
    const admin = directory("teacher", "platform_admin", id);
    expect(admin.links).toHaveLength(8);
    expect(new Set(admin.links).size).toBe(8);
    expect(admin.html).toContain("Account access control");
    expect(directory("teacher", "user", id).html).not.toContain(
      "Account access control",
    );
  });
});
