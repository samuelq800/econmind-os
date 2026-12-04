// Serve the statically exported OS with local-only synthetic account and seat responses.
// Build with a loopback Supabase URL and fixture key. The preview never forwards requests.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createReadStream, existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { resolve, sep } from "node:path";
import { once } from "node:events";
import { pathToFileURL } from "node:url";
import { POLICY_ACKNOWLEDGEMENT_RELEASE } from "../lib/legal/policy-release.ts";

const origin = "http://127.0.0.1:4317";
const fixtureKey = "season1-local-fixture";
const myTeamUrl = "/season1/my-team/#world-office";
const password = "preview-only";
const officeNames = { FINANCE: "Finance & Economy", TRADE: "Trade" };
const profiles = {
  organizer: { team: false, country: null, offices: [], admin: true },
  player: { team: true, country: "01", offices: ["FINANCE", "TRADE"] },
  solo: { team: false, country: null, offices: [] },
  waiting: { team: true, country: null, offices: [] },
  country: { team: true, country: "01", offices: [] },
  membershipchanged: { team: true, country: null, offices: [], countryReason: "NO_ACTIVE_MEMBERSHIP" },
  seatunavailable: { team: true, country: "01", offices: [], seatUnavailable: true },
  failure: { team: true, country: null, offices: [], fails: true },
};
const names = Object.keys(profiles);
const userId = (name) => `11111111-1111-4111-8111-${String(names.indexOf(name) + 1).padStart(12, "0")}`;
const mime = {
  html: "text/html", js: "text/javascript", css: "text/css", json: "application/json",
  svg: "image/svg+xml", png: "image/png", jpg: "image/jpeg", webp: "image/webp", woff2: "font/woff2",
};
const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
const token = (name) => `${encode({ alg: "HS256", typ: "JWT" })}.${encode({ fixture: name })}.fixture`;
const byToken = new Map(names.map((name) => [token(name), name]));

function user(name) {
  return {
    id: userId(name), email: `${name}@fixture.invalid`, aud: "authenticated", role: "authenticated",
    app_metadata: { provider: "email" }, user_metadata: { display_name: `Fixture ${name}` },
    created_at: "2026-01-01T00:00:00Z", is_anonymous: false,
  };
}

function session(name) {
  return {
    user: user(name), access_token: token(name), refresh_token: `local-${name}`,
    expires_in: 3600, token_type: "bearer",
  };
}

function reply(res, status, value) {
  res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  res.end(JSON.stringify(value));
}

async function readJson(req) {
  let text = "";
  for await (const chunk of req) {
    text += chunk;
    if (text.length > 8192) throw new Error("Preview request is too large");
  }
  return JSON.parse(text || "{}");
}

function serveOffice(res, url) {
  const role = url.searchParams.get("role")?.toUpperCase();
  assert(Object.hasOwn(officeNames, role));
  res.writeHead(200, { "Content-Type": "text/html", "Cache-Control": "no-store" });
  res.end(`<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>Fixture office</title><body style="font:16px system-ui;margin:24px;background:#eef6f4;color:#182b28">
    <h1>Isolated office fixture</h1><p id="office-status">Waiting for the parent’s seat check.</p>
    <script>
      window.EconMindPlayerSeat = { async bind({ auth, receipt, countryId, officeId }) {
        const own = auth.currentSession()?.subject;
        const approved = location.origin === parent.location.origin &&
          own === receipt.session.authSubjectId && Boolean(await auth.getAccessToken()) &&
          receipt.bindings.some(({ identity }) => identity.authSubjectId === own &&
            identity.countryId === countryId && identity.officeId === officeId);
        if (approved) document.getElementById("office-status").textContent = "Fixture seat verified: ${role}. No execution service.";
        return approved;
      } };
      document.dispatchEvent(new Event("econmind-country-runtime-ready"));
    </script></body></html>`);
}

export async function startSeason1Fixture({ root = "out", onSeatRead = () => {} } = {}) {
  const base = resolve(root);
  const chunks = resolve(base, "_next/static/chunks");
  assert(existsSync(chunks), "Build the static export before opening the preview.");
  assert(readdirSync(chunks).filter((file) => file.endsWith(".js")).some((file) => {
    const contents = readFileSync(resolve(chunks, file), "utf8");
    return contents.includes(origin) && contents.includes(fixtureKey);
  }), "Rebuild with the loopback Supabase URL and synthetic preview key.");
  const localPolicy = "connect-src 'self'; form-action 'self'; frame-src 'self'; base-uri 'self'; object-src 'none'";
  let entryControl = { state: "open", revision: 0, changedAt: "2026-12-01T00:00:00Z" };
  let lobbyOpening = { opensAt: "2026-11-30T00:00:00Z", serverNow: "2026-12-01T00:00:00Z", isOpen: true };
  const testers = new Set(names.filter((name) => name !== "organizer"));
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, origin);
      if (req.headers.host !== "127.0.0.1:4317") return reply(res, 403, {});
      res.setHeader("Content-Security-Policy", localPolicy);
      const name = byToken.get(req.headers.authorization?.replace(/^Bearer /, ""));
      const account = profiles[name];
      const path = url.pathname;
      if (path === "/auth/v1/token" && req.method === "POST" && req.headers.apikey === fixtureKey) {
        const request = await readJson(req);
        const selected = request.email?.match(/^([a-z]+)@fixture\.invalid$/)?.[1];
        if (request.password === password && Object.hasOwn(profiles, selected)) return reply(res, 200, session(selected));
        const refresh = request.refresh_token?.match(/^local-([a-z]+)$/)?.[1];
        if (Object.hasOwn(profiles, refresh)) return reply(res, 200, session(refresh));
        return reply(res, 400, { message: "Use one of the local fixture accounts." });
      }
      if (path === "/auth/v1/logout" && name) return reply(res, 200, {});
      if (path === "/auth/v1/user" && name) return reply(res, 200, user(name));
      if (path === "/rest/v1/profiles" && name && req.method === "GET") return reply(res, 200, [{
        role: "student", platform_role: account.admin ? "platform_admin" : "user", account_status: "active", display_name: `Fixture ${name}`, avatar_url: null, onboarding_path: "visitor", school_id: null,
      }]);
      if (path.startsWith("/rest/v1/rpc/") && name && req.method === "POST") {
        const member = account.team ? { teamId: "fixture-team", memberRole: "member", isReady: false } : null;
        if (path.endsWith("/get_my_policy_acknowledgement_status")) return reply(res, 200, {
          user_id: userId(name), release_id: POLICY_ACKNOWLEDGEMENT_RELEASE, complete: true,
        });
        if (path.endsWith("/get_world_preseason_opening")) return reply(res, 200, lobbyOpening);
        if (path.endsWith("/set_world_preseason_opening")) {
          if (!account.admin) return reply(res, 403, { code: "42501" });
          const change = await readJson(req);
          if (!Number.isFinite(Date.parse(change.p_opens_at))) return reply(res, 400, { code: "22023" });
          lobbyOpening = { ...lobbyOpening, opensAt: change.p_opens_at, isOpen: Date.parse(change.p_opens_at) <= Date.parse(lobbyOpening.serverNow) };
          return reply(res, 200, lobbyOpening);
        }
        if (path.endsWith("/get_season1_world_entry_control")) return reply(res, 200, { ...entryControl, isTester: testers.has(name) });
        if (path.endsWith("/find_season1_world_tester")) {
          if (!account.admin) return reply(res, 403, { code: "42501" });
          const { p_email: email } = await readJson(req);
          const match = names.find((candidate) => `${candidate}@fixture.invalid` === email?.trim().toLowerCase());
          return reply(res, 200, match ? { userId: userId(match), isTester: testers.has(match) } : null);
        }
        if (path.endsWith("/set_season1_world_tester")) {
          if (!account.admin) return reply(res, 403, { code: "42501" });
          const { p_user_id: id, p_allowed: allowed } = await readJson(req);
          const match = names.find((candidate) => userId(candidate) === id);
          if (!match || typeof allowed !== "boolean") return reply(res, 400, { code: "22023" });
          if (allowed) testers.add(match);
          else testers.delete(match);
          return reply(res, 200, allowed);
        }
        if (path.endsWith("/set_season1_world_entry_control")) {
          const change = await readJson(req);
          if (!account.admin) return reply(res, 403, { code: "42501" });
          if (change.p_expected_revision !== entryControl.revision) return reply(res, 409, { code: "40001" });
          if (!["open", "paused"].includes(change.p_state)) return reply(res, 400, { code: "22023" });
          entryControl = { state: change.p_state, revision: entryControl.revision + 1, changedAt: new Date().toISOString() };
          return reply(res, 200, { ...entryControl, isTester: testers.has(name) });
        }
        if (path.endsWith("/get_world_preseason_my_pending_team_ids")) return reply(res, 200, []);
        if (path.endsWith("/get_world_preseason_lobby")) return reply(res, 200, {
          membership: member, season: { config: { roles: [] } }, teamMessages: [], applications: [],
        });
        if (path.endsWith("/get_world_preseason_my_team")) {
          if (account.fails) return reply(res, 503, { message: "Fixture membership lookup unavailable." });
          return reply(res, 200, {
            team: account.team ? { id: "fixture-team", name: "Fixture Team", code: "DEMO", status: "open", capacity: 6 } : null,
            membership: member, members: [],
          });
        }
      }
      if (path === "/v1/season1/my-country" && account && req.method === "GET") return reply(res, 200,
        account.country
          ? { ok: true, kind: "BOUND", countryCode: account.country, href: `/?atlas=explorer&country=${account.country}`, worldAuthorityGranted: false }
          : { ok: true, kind: "UNBOUND", reason: account.countryReason ?? "NO_CONFIRMED_ALLOCATION", worldAuthorityGranted: false });
      if (path === "/v1/current-seat" && account && req.method === "POST") {
        onSeatRead(name);
        const { requestId } = await readJson(req);
        const envelope = { requestId, schemaVersion: "world-current-seat-v1" };
        if (account.seatUnavailable) return reply(res, 503, { ...envelope, ok: false, error: { code: "READ_BINDING_UNAVAILABLE" } });
        if (!account.offices.length) return reply(res, 403, { ...envelope, ok: false, error: { code: "CURRENT_SEAT_REQUIRED" } });
        return reply(res, 200, {
          ...envelope, ok: true, session: { authSubjectId: userId(name) }, world: { worldId: "FIXTURE" },
          bindings: account.offices.map((officeId) => ({
            source: "SERVER_VERIFIED_READ_BINDING", capability: "READ_AUTHORIZED_PROJECTION_AND_FINAL", seatState: "ACTIVE",
            identity: {
              authSubjectId: userId(name), worldId: "FIXTURE", classification: "OFFICE_PRIVATE",
              countryId: `COUNTRY_${account.country}`, officeId,
            },
          })),
        });
      }
      if (path === "/season1-immersive/index.html" && req.method === "GET") return serveOffice(res, url);
      if (path === "/fixture" && req.method === "GET") {
        res.writeHead(200, { "Content-Type": "text/html" });
        return res.end(`<!doctype html><meta name="viewport" content="width=device-width"><h1>Season 1 isolated preview</h1>
          <p>Use <code>player@fixture.invalid</code> (seated), <code>solo@fixture.invalid</code> (no team),
          <code>waiting@fixture.invalid</code> (awaiting country), <code>country@fixture.invalid</code> (no office),
          or <code>failure@fixture.invalid</code> (lookup failure). Password for every fixture: <code>preview-only</code>.</p>
          <p>The login and seats are synthetic. This server has no World command endpoint.</p><p><a href="/">Open the EconMind homepage</a></p>`);
      }
      if (req.method !== "GET" || !/^\/[A-Za-z0-9/_\.\-]*$/.test(path)) return reply(res, 404, {});
      const file = resolve(base, "." + path);
      if (!file.startsWith(base + sep) && file !== base) return reply(res, 404, {});
      const candidate = existsSync(file) && statSync(file).isDirectory() ? resolve(file, "index.html") : file;
      if (!existsSync(candidate) || !statSync(candidate).isFile()) return reply(res, 404, {});
      res.writeHead(200, { "Content-Type": mime[candidate.split(".").at(-1)] ?? "application/octet-stream" });
      createReadStream(candidate).pipe(res);
    } catch (error) {
      reply(res, 500, { message: String(error) });
    }
  });
  server.listen(4317, "127.0.0.1");
  await once(server, "listening");
  return server;
}

async function check() {
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? "playwright");
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ["--no-sandbox"] });
  const reads = [];
  const server = await startSeason1Fixture({ root: process.env.SEASON1_PREVIEW_EXPORT, onSeatRead: (name) => reads.push(name) });
  const openPage = async (width) => {
    const context = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: "block" });
    await context.route("**/*", (route) => route.request().url().startsWith(origin + "/") ? route.continue() : route.abort());
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    return page;
  };
  const signIn = async (page, name) => {
    await page.getByRole("button", { name: "Sign in", exact: true }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByPlaceholder("you@example.com", { exact: true }).fill(`${name}@fixture.invalid`);
    await dialog.locator('input[type="password"]').first().fill(password);
    await dialog.getByRole("button", { name: "Sign in", exact: true }).click();
  };
  const chooseFinance = async (p) => {
    await p.getByText("Choose which assigned office to enter.", { exact: true }).waitFor();
    assert.equal(await p.locator("#world-office iframe").count(), 0, "the generic link must not choose an office");
    await p.getByRole("button", { name: /Enter C01.*Finance/ }).click();
    await p.frameLocator('iframe[title^="Official office:"]').getByText("Fixture seat verified: FINANCE. No execution service.", { exact: true }).waitFor();
  };
  try {
    const desktop = await openPage(1440);
    await desktop.goto(origin + "/");
    assert.equal(await desktop.getByRole("navigation", { name: "Primary navigation" }).getByRole("link", { name: "Enter World", exact: true }).getAttribute("href"), myTeamUrl);
    const promo = desktop.getByRole("complementary", { name: "Season 1 announcement" });
    await promo.getByRole("link", { name: "Enter World", exact: true }).waitFor();
    assert.equal(await promo.getByRole("link", { name: "Enter World", exact: true }).getAttribute("href"), myTeamUrl);
    await desktop.locator('a.home-primary-action[href="/season1/my-team/#world-office"]').click();
    await desktop.waitForURL(origin + myTeamUrl);
    await signIn(desktop, "player");
    await chooseFinance(desktop);
    assert.equal(desktop.url(), origin + myTeamUrl);
    const before = reads.length;
    await desktop.reload();
    await chooseFinance(desktop);
    assert.ok(reads.length > before, "refresh must ask the seat service again");
    await desktop.goto(origin + "/");
    await desktop.locator('a.home-primary-action[href="/season1/my-team/#world-office"]').click();
    await chooseFinance(desktop);
    assert.equal(await desktop.getByRole("dialog", { name: "Welcome back" }).count(), 0);
    await desktop.getByRole("button", { name: "Back to Season Overview", exact: true }).click();
    await desktop.getByRole("heading", { name: "Season overview" }).waitFor();
    await desktop.getByText("World start time unavailable", { exact: true }).waitFor();
    await desktop.getByText(/Team lobby open/).waitFor();
    await desktop.getByText("Office responsibilities").click();
    assert.equal(await desktop.getByRole("button", { name: /Enter.*Captain/ }).count(), 0);
    await desktop.getByRole("button", { name: "Enter C01 · Trade", exact: true }).click();
    await desktop.frameLocator('iframe[title="Official office: C01 · Trade"]').getByText(/Fixture seat verified: TRADE/).waitFor();
    const accountButton = desktop.getByRole("button", { name: /Open account menu for Fixture player/ });
    await accountButton.click();
    await desktop.getByRole("button", { name: "Sign out", exact: true }).click();
    await desktop.getByRole("heading", { name: /Sign in with an individual account/ }).waitFor();
    assert.equal(await desktop.locator('iframe[title^="Official office:"]').count(), 0);
    await signIn(desktop, "player");
    await chooseFinance(desktop);
    console.log("PASS homepage and promo, signed-out entry and return, existing session, refresh, overview, assigned office switch and same-account re-login");

    const phone = await openPage(390);
    await phone.goto(origin + "/");
    await phone.getByRole("button", { name: "Toggle navigation" }).click();
    await phone.getByRole("navigation", { name: "Mobile navigation" }).getByRole("link", { name: "Enter World", exact: true }).click();
    await phone.waitForURL(origin + myTeamUrl);
    await signIn(phone, "solo");
    await phone.locator("#world-office").getByRole("link", { name: "Find a team" }).waitFor();
    assert.equal(await phone.locator('iframe[title^="Official office:"]').count(), 0);
    const scrollWidth = await phone.evaluate(() => document.documentElement.scrollWidth);
    assert.ok(scrollWidth <= 390, `Mobile content overflows: ${scrollWidth}px`);

    for (const [name, expected] of [
      ["waiting", "Your team is waiting for a confirmed country assignment."],
      ["country", "Your country is confirmed. Your World office is still awaiting assignment."],
      ["membershipchanged", "No active team membership was found for this account. Check that you are signed in with the account you used to join your team."],
      ["seatunavailable", "Your World seat could not be loaded."],
      ["failure", "Retry team lookup"],
    ]) {
      const page = await openPage(390);
      await page.goto(origin + myTeamUrl);
      await signIn(page, name);
      const target = page.locator("#world-office");
      await target.getByText(expected, { exact: true }).waitFor();
      assert.equal(await target.getByRole("link", { name: "Find a team" }).count(), 0);
      assert.equal(await target.locator("iframe").count(), 0);
      await page.context().close();
    }
    console.log("PASS 390px menu and all unmatched member flows; no iframe or false recruitment");

    const ordinaryAdminPage = await desktop.context().newPage();
    await ordinaryAdminPage.goto(origin + "/admin/world/");
    await ordinaryAdminPage.getByText("Platform administrator access is required.", { exact: true }).waitFor();
    assert.equal(await ordinaryAdminPage.getByRole("button", { name: "Pause player entry" }).count(), 0);
    await ordinaryAdminPage.close();
    const organizer = await openPage(1100);
    await organizer.goto(origin + "/admin/world/");
    await signIn(organizer, "organizer");
    await organizer.getByRole("button", { name: /Open account menu for Fixture organizer/ }).waitFor();
    await organizer.goto(origin + "/admin/world/");
    await organizer.getByRole("button", { name: "Pause player entry" }).click();
    await organizer.getByRole("button", { name: "Confirm pause" }).click();
    await organizer.getByText("Player entry paused.", { exact: true }).waitFor();
    await desktop.bringToFront();
    await desktop.evaluate(() => window.dispatchEvent(new Event("online")));
    await desktop.getByText(/World office access is paused/).waitFor();
    assert.equal(await desktop.locator('iframe[title^="Official office:"]').count(), 0);
    const seatReadsBeforeReload = reads.length;
    await desktop.reload();
    await desktop.getByText(/World office access is paused/).waitFor();
    assert.equal(reads.length, seatReadsBeforeReload, "paused entry must not request a player seat");
    await organizer.getByRole("button", { name: "Open player entry" }).click();
    await organizer.getByRole("button", { name: "Confirm opening" }).click();
    await organizer.getByText("Player entry opened.", { exact: true }).waitFor();
    await desktop.bringToFront();
    await desktop.evaluate(() => window.dispatchEvent(new Event("online")));
    await chooseFinance(desktop);
    await organizer.getByLabel("Opening time (UTC)").fill("2027-01-02T03:04");
    await organizer.getByRole("button", { name: "Save lobby schedule" }).click();
    await organizer.getByText("Team lobby opening time saved.", { exact: true }).waitFor();
    await organizer.getByText("The lobby is scheduled to open.", { exact: true }).waitFor();
    console.log("PASS administrator access, pause closes an existing office, paused refresh avoids seat lookup, and reopening restores entry");
    await organizer.getByLabel("Account email").fill("player@fixture.invalid");
    await organizer.getByRole("button", { name: "Find account" }).click();
    await organizer.getByRole("button", { name: "Remove tester" }).click();
    await organizer.getByText("Tester removed.", { exact: true }).waitFor();
    await desktop.bringToFront();
    await desktop.evaluate(() => window.dispatchEvent(new Event("online")));
    await desktop.getByText(/limited to approved testers/).waitFor();
    assert.equal(await desktop.locator('iframe[title^="Official office:"]').count(), 0);
    await organizer.getByRole("button", { name: "Add tester" }).click();
    await organizer.getByText("Tester added.", { exact: true }).waitFor();
    await desktop.bringToFront();
    await desktop.evaluate(() => window.dispatchEvent(new Event("online")));
    await chooseFinance(desktop);
    console.log("PASS exact email lookup, tester removal denies and closes office, re-adding restores pilot access");
  } finally {
    await browser.close();
    server.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.includes("--test")) await check();
  else {
    await startSeason1Fixture({ root: process.env.SEASON1_PREVIEW_EXPORT });
    console.log(`Local-only fixture preview: ${origin}/fixture`);
  }
}
