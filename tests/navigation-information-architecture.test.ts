import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { MOBILE_NAVIGATION_GROUPS, NAVIGATION_SECTIONS, availableNavigationSections, isNavigationSectionActive } from "@/lib/platform/feature-flags";
import { pageAccessForPath } from "@/lib/platform/access-control";
import { policyByKey } from "@/lib/legal/document-registry";

const navbar = readFileSync("components/layout/navbar.tsx", "utf8");
const footer = readFileSync("components/layout/footer.tsx", "utf8");
const rootLayout = readFileSync("app/layout.tsx", "utf8");
const applicationShell = readFileSync("components/layout/application-shell.tsx", "utf8");
const teamPage = readFileSync("components/team/team-page.tsx", "utf8");
const simulationNavigation = readFileSync("lib/platform/simulation-navigation.ts", "utf8");

const expectedTopLevelLabels = [
  "Home",
  "About",
  "Explore",
  "Learn",
  "Lab",
  "Simulation",
  "League",
  "Enter World",
  "Season 1",
  "Competition",
  "Activity Archive",
  "Teams",
  "Community & Legal",
  "Workspace",
];

function routeHasPage(route: string) {
  if (route === "https://world.econmind.group/") return true;
  const path = route.split("#")[0].replace(/\/+$/, "");
  return existsSync(`app${path}/page.tsx`) || (Boolean(policyByKey(path.replace(/^\/legal\//, ""))) && existsSync("app/legal/[...slug]/page.tsx"));
}

describe("Phase 2 information architecture", () => {
  it("keeps Home and About as direct primary destinations in the agreed order", () => {
    expect(NAVIGATION_SECTIONS.map((section) => section.label)).toEqual(expectedTopLevelLabels);
    expect(availableNavigationSections().map((section) => section.label)).toEqual(expectedTopLevelLabels);
    expect(MOBILE_NAVIGATION_GROUPS.map((group) => group.label)).toEqual(expectedTopLevelLabels);
  });

  it("only presents existing application routes and keeps simulation as a first-level entry", () => {
    for (const section of NAVIGATION_SECTIONS) {
      expect(routeHasPage(section.href)).toBe(true);
      for (const item of section.children) expect(routeHasPage(item.href)).toBe(true);
    }
    expect(NAVIGATION_SECTIONS.find((section) => section.id === "simulation")?.children).toEqual([]);
    expect(NAVIGATION_SECTIONS.find((section) => section.id === "season1")?.href).toBe("/season1");
  });

  it("routes both player shortcuts to the assigned office and labels the public preview", () => {
    const world = NAVIGATION_SECTIONS.find((section) => section.id === "world");
    const href = "/season1/my-team/#world-office";
    expect(world?.href).toBe(href);
    expect(MOBILE_NAVIGATION_GROUPS.find(group => group.label === "Enter World")?.href).toBe(href);
    expect(isNavigationSectionActive(world!, "/season1/my-team/")).toBe(true);
    expect(isNavigationSectionActive(world!, "/season1/")).toBe(false);
    const lobby = NAVIGATION_SECTIONS.find(section => section.id === "season1")!;
    expect(isNavigationSectionActive(lobby, "/season1/my-team/")).toBe(false);
    expect(world?.children.map(({ href, label }) => ({ href, label }))).toEqual([
      { href: "https://world.econmind.group/", label: "World preview (read-only)" },
      { href: "/season1/", label: "Join Season 1" },
    ]);
  });

  it("uses one configuration for desktop, mobile and footer navigation", () => {
    expect(navbar).toContain("availableNavigationSections");
    expect(navbar).toContain("links.map((section) => {");
    expect(navbar).toContain("isNavigationSectionActive");
    expect(navbar).toContain("compactDesktopSectionIds");
    expect(navbar).toContain('"season1"');
    expect(navbar).toContain("xl:flex 2xl:flex");
    expect(navbar).toContain("xl:hidden");
    expect(navbar).toContain("2xl:flex");
    expect(footer).toContain("availableNavigationSections");
    expect(footer).toContain("primaryLinks");
  });

  it("shows Competition as a first-level destination with only essential sublinks", () => {
    const competition = NAVIGATION_SECTIONS.find((section) => section.id === "competition");
    expect(competition?.href).toBe("/competition");
    expect(competition?.children.map((item) => item.href)).toEqual([
      "/competition/profile",
      "/competition/lobby",
      "/competition/team",
    ]);
    expect(navbar).toContain('"season1", "competition"');
    expect(isNavigationSectionActive(competition!, "/competition/lobby/teams")).toBe(true);
  });

  it("presents the native Activity Archive as a direct desktop and mobile destination", () => {
    const archive = NAVIGATION_SECTIONS.find((section) => section.id === "activity-archive");
    expect(archive?.href).toBe("/activity-archive");
    expect(archive?.children).toEqual([]);
    expect(pageAccessForPath("/activity-archive/").audience).toBe("public");
    expect(pageAccessForPath("/activity-archive/upload").audience).not.toBe("public");
    expect(navbar).toMatch(/compactDesktopSectionIds = new Set\([^\n]+"activity-archive"/);
    expect(MOBILE_NAVIGATION_GROUPS.find((group) => group.label === "Activity Archive")?.href).toBe(archive?.href);
    expect(isNavigationSectionActive(archive!, "/activity-archive/")).toBe(true);
    const page = readFileSync("app/activity-archive/page.tsx", "utf8");
    const workspace = readFileSync("components/activity-archive/archive.tsx", "utf8");
    expect(page).toContain("<ActivityArchive />");
    expect(workspace).toContain("useAuth()");
    expect(page + workspace).not.toMatch(/chatgpt\.site|archiveBetaUrl|location\.replace/i);
  });

  it("resolves specific Team routes before the broad League root", () => {
    const league = NAVIGATION_SECTIONS.find((section) => section.id === "league");
    const teams = NAVIGATION_SECTIONS.find((section) => section.id === "teams");
    expect(league).toBeDefined();
    expect(teams).toBeDefined();
    expect(isNavigationSectionActive(league!, "/league/teams")).toBe(false);
    expect(isNavigationSectionActive(teams!, "/league/teams")).toBe(true);
    expect(isNavigationSectionActive(league!, "/league/world")).toBe(true);
  });

  it("keeps the global shell singular and leaves existing Simulation navigation intact", () => {
    expect(rootLayout).toContain("<ApplicationShell>{children}</ApplicationShell>");
    expect(applicationShell).toContain("<RegisteredAppGate><Navbar />{children}<Footer /></RegisteredAppGate>");
    expect(teamPage).not.toContain("components/layout/navbar");
    expect(teamPage).not.toContain("<Navbar");
    for (const label of ["12-Country Teaching Simulation", "1973 Oil Shock", "Scenario Studio", "Model Battle"]) {
      expect(simulationNavigation).toContain(label);
    }
  });

  it("uses one management entry on desktop and mobile and keeps World separate", () => {
    expect(navbar.match(/href="\/admin\/center"/g)).toHaveLength(2);
    expect(navbar).toContain('pageAccessForPath("/admin/center")');
    expect(navbar).toContain('href="/admin/world"');
    expect(navbar).toContain('href="/admin/live-world"');
    expect(navbar).not.toContain("is_credential_source_observer");
    for (const path of ["credentials", "mail", "governance", "daily-brief", "viewer-invitations"]) {
      expect(navbar).not.toContain(`href="/admin/${path}"`);
    }
    expect(navbar).not.toContain('href="/learn/research/admin"');
    expect(navbar).not.toContain('href="/competition/admin"');
  });
});
