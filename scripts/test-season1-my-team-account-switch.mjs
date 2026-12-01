// Browser regression for the real My Team component with synthetic auth and RPCs.
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { build } = createRequire(require.resolve("vite"))("esbuild");
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? "playwright");

const authFixture = `
import {useSyncExternalStore} from "react";
export function useAuth() {
  const id = useSyncExternalStore(cb => {
    addEventListener("switch-player", cb);
    return () => removeEventListener("switch-player", cb);
  }, () => window.player);
  return {user:{id}, loading:false, roleLoading:false};
}`;

const clientFixture = `
export const getSupabaseBrowserClient = () => null;
export const throwIfSupabaseError = error => { if(error) throw new Error(error.message); };
export const requireSupabaseBrowserClient = () => ({
  auth:{onAuthStateChange(cb){
    cb("INITIAL_SESSION",{user:{id:window.player},expires_at:Date.now()/1000+300,access_token:"fixture-" + window.player});
    return {data:{subscription:{unsubscribe(){}}}};
  }},
  rpc: async name => {
    const id = window.player;
    if (name === "world_preseason_set_my_readiness") {
      await new Promise(resolve => window.finishAction = resolve);
      return {data:null};
    }
    if (name === "get_world_preseason_my_pending_team_ids") return {data:[]};
    const member = id === "A";
    if (name === "get_world_preseason_my_team") {
      window.teamReads.push(id);
      if (id === "C") return {error:{message:"Membership temporarily unavailable"}};
      return {data:{team: member ? {id:"teamA",name:"Team Alpha",code:"alpha",status:"open",capacity:6} : null,
        membership:member ? {memberRole:"member",isReady:false} : null, members:[]}};
    }
    if (name === "get_world_preseason_lobby") return {data:{membership:member ? {teamId:"teamA"} : null,
      season:{config:{roles:[]}},applications:[],teamMessages:[]}};
    throw Error("Unexpected RPC " + name);
  }
});
`;

const { outputFiles } = await build({
  stdin: {
    contents: `import React from "react"; import {createRoot} from "react-dom/client";
      import {Season1MyTeam} from "./components/season1/season1-my-team";
      window.player="A";window.teamReads=[];createRoot(document.getElementById("root")).render(<Season1MyTeam/>);`,
    loader: "tsx", resolveDir: process.cwd(),
  },
  bundle: true, write: false, logLevel: "silent", platform:"browser",
  define: {
    "process.env": "{}",
    "process.env.NODE_ENV": '"production"',
    "process.env.NEXT_PUBLIC_WORLD_PLAYER_ENABLED": '"true"',
    "process.env.NEXT_PUBLIC_WORLD_COUNTRY_NAVIGATION_ENABLED": '"true"',
  },
  plugins: [{ name:"synthetic-services", setup(build) {
    build.onResolve({filter:/auth\/auth-provider$/}, () => ({path:"auth",namespace:"fixture"}));
    build.onResolve({filter:/supabase\/client$|^\.\/client$/}, a =>
      a.path.endsWith("supabase/client") || a.importer.endsWith("lib/supabase/season1.ts")
        ? {path:"client",namespace:"fixture"} : undefined);
    build.onLoad({filter:/.*/,namespace:"fixture"}, a => ({contents:a.path === "auth" ? authFixture : clientFixture,resolveDir:process.cwd()}));
  }}],
});
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH || undefined});
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(5000);
  page.on("pageerror", error => console.error(error.message));
  const countries = [];
  let lastSeat = "A";
  await page.route("http://localhost:4173/**", async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/app.js") return route.fulfill({contentType:"application/javascript",body:outputFiles[0].text});
    if (path === "/v1/current-seat") {
      const {requestId,schemaVersion} = route.request().postDataJSON();
      const match = /^Bearer fixture-([ABC])$/.exec(route.request().headers().authorization || "");
      if (!match) return route.fulfill({status:401,json:{}});
      const id = match[1];
      lastSeat = id;
      return route.fulfill({json:{ok:true,requestId,schemaVersion,session:{authSubjectId:id},world:{worldId:"WORLD"},
        bindings:[{source:"SERVER_VERIFIED_READ_BINDING",capability:"READ_AUTHORIZED_PROJECTION_AND_FINAL",seatState:"ACTIVE",
          identity:{authSubjectId:id,worldId:"WORLD",classification:"OFFICE_PRIVATE",countryId:"COUNTRY_01",officeId:"FINANCE"}}]}});
    }
    if (path === "/v1/season1/my-country") {
      countries.push(route.request().headers().authorization);
      return route.fulfill({status:503,json:{}});
    }
    if (path !== "/") return route.fulfill({status:404,body:""});
    return route.fulfill({contentType:"text/html",body:'<div id="root"></div><script src="/app.js"></script>'});
  });
  await page.goto("http://localhost:4173/");
  await page.getByText("Team Alpha",{exact:true}).waitFor();
  await page.getByRole("button",{name:"Mark ready",exact:true}).click();
  await page.waitForFunction(() => typeof window.finishAction === "function");
  const switchTo = id => page.evaluate(id => {window.player=id;dispatchEvent(new Event("switch-player"));},id);
  const office = page.locator("#world-office");
  await switchTo("B");
  await office.getByRole("link",{name:"Find a team"}).waitFor();
  await office.getByRole("button",{name:"Enter C01 · Finance & Economy"}).waitFor();
  assert.equal(lastSeat,"B");
  const reads = await page.evaluate(() => [...window.teamReads]);
  await page.evaluate(() => {window.finishAction();return new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));});
  assert.deepEqual(await page.evaluate(() => window.teamReads),reads);
  assert.equal(await page.getByText("Readiness updated.",{exact:true}).count(),0);
  assert.equal(await page.getByText("Team Alpha",{exact:true}).count(),0);
  await switchTo("C");
  await office.getByRole("button",{name:"Retry team lookup"}).waitFor();
  await office.getByRole("button",{name:"Enter C01 · Finance & Economy"}).waitFor();
  assert.equal(lastSeat,"C");
  assert.equal(await office.getByRole("link",{name:"Find a team"}).count(),0);
  assert.ok(countries.length > 0 && countries.every(header => header === "Bearer fixture-A"));
  console.log("PASS pending A mutation followed by B sign-in; independent seats for B (no team) and C (team read failed)");
} finally {
  await browser.close();
}
