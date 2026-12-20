import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const center = readFileSync("components/admin/management-center.tsx", "utf8");
const consoleSource = readFileSync("components/admin/account-access-console.tsx", "utf8");
const provider = readFileSync("components/auth/auth-provider.tsx", "utf8");
const functionSource = readFileSync("supabase/functions/moderate-account-access/index.ts", "utf8");
const migration = readFileSync("supabase/migrations/20260831010000_add_reversible_account_suspension.sql", "utf8");
const workflow = readFileSync(".github/workflows/deploy-supabase.yml", "utf8");
const suspensionWorkflow = readFileSync(".github/workflows/apply-account-suspension-migration.yml", "utf8");
const pagesWorkflow = readFileSync(".github/workflows/deploy-pages.yml", "utf8");

describe("designated account moderation", () => {
  it("keeps the control restricted, reversible, and audited", () => {
    expect(functionSource).toContain('const DESIGNATED_ADMIN_ID = "ffc87a95-f535-4781-9c2d-c2fac962ea9e"');
    expect(functionSource).toContain('const DESIGNATED_TARGET_ID = "1396ed21-aef3-4827-a2b9-dd25d4be21a7"');
    expect(functionSource).toContain('profile?.platform_role !== "platform_admin"');
    expect(functionSource).toContain('ban_duration: nextSuspended ? "876000h" : "none"');
    expect(functionSource).toContain('action: nextSuspended ? "access_restricted" : "access_restored"');
    expect(functionSource).toContain("accountIsBanned");
    expect(functionSource).toContain("isPendingAccessStateSchema");
  });

  it("shows the console only to the designated administrator and signs suspended users out of the app", () => {
    expect(center).toContain("designatedAccountModerator && moderating");
    expect(center).toContain("Account access control");
    expect(consoleSource).toContain("account-access-code-stream");
    expect(provider).toContain('account_status === "suspended"');
    expect(provider).toContain('select("role,platform_role,account_status,display_name,avatar_url")');
    expect(provider).not.toContain('.select("account_status")');
    expect(provider).toContain('supabase.auth.signOut({ scope: "local" })');
  });

  it("initializes auth once from the subscribed initial session", () => {
    expect(provider).toContain("onAuthStateChange");
    expect(provider).not.toContain("auth.getSession()");
  });

  it("does not refresh or replace page-local control state on focus changes", () => {
    expect(provider).toContain("Access is checked when the account session changes");
    expect(provider).not.toContain('window.addEventListener("focus"');
    expect(provider).not.toContain('document.addEventListener("visibilitychange"');
  });

  it("persists a reversible suspension state and deploys its protected function", () => {
    expect(migration).toContain("account_status");
    expect(migration).toContain("account_status_changed_by");
    expect(migration).toContain("coalesce(auth.role(), '') <> 'service_role'");
    expect(migration).toContain("new.account_status := old.account_status");
    expect(workflow).toContain("moderate-account-access");
    expect(workflow).toContain("inputs.apply_migrations == false && inputs.deploy_workers == false");
    expect(suspensionWorkflow).toContain("20260831010000_add_reversible_account_suspension.sql");
    expect(suspensionWorkflow).toContain("information_schema.columns");
    expect(pagesWorkflow).toContain('--data-urlencode "select=account_status"');
  });
});
