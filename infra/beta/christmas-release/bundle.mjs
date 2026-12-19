// All inputs are local and pinned by assemble.py. Nothing in this build is served by Pages.
import assert from "node:assert/strict";
import fs from "node:fs";
import crypto from "node:crypto";
import path from "node:path";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";

const require = createRequire(import.meta.url);
const m = process.argv[2],
  root = path.resolve("src"),
  web = path.join(root, "public");
const read = (key) => fs.readFileSync(path.join(root, key), "utf8");
const vendor = path.resolve("vendor");
for (const [name, version] of Object.entries({
  react: "19.2.7",
  "react-dom": "19.2.7",
  "lucide-react": "0.545.0",
}))
  assert.equal(require(path.join(m, name, "package.json")).version, version);

const globals = read("app/globals.css");
const additional = `@font-face{font-family:Lobster;src:url("FONT_PATH") format("woff2");font-display:swap}
*,:before,:after{box-sizing:border-box;border:0 solid;margin:0;padding:0}
html{font:16px/1.5 Arial,Helvetica,sans-serif;background:#070e19;color-scheme:dark;-webkit-text-size-adjust:100%;-webkit-font-smoothing:antialiased}
body{margin:0;min-height:100vh}a{color:inherit;text-decoration:none}
button,input,textarea{font:inherit;letter-spacing:inherit;color:inherit;background:transparent;border-radius:0;appearance:none}
button,a{cursor:pointer;-webkit-tap-highlight-color:transparent}button:disabled{cursor:default}button:focus-visible,a:focus-visible{outline:2px solid #fbd987;outline-offset:3px}
img,svg,canvas{display:block;vertical-align:middle}h1,h2,h3,p{font:inherit}small{font-size:80%}strong{font-weight:bolder}[hidden]{display:none!important}
.lobster{--christmas-script:Lobster}
${globals.slice(globals.indexOf(".brand-badge-mini {"), globals.indexOf(".brand-beta {"))}
.pilot-content>header{display:flex;height:65px;align-items:center;padding-inline:clamp(20px,3.2vw,56px);justify-content:space-between}
.brand-home-link{display:flex;align-items:center;gap:12px;font-size:14px;font-weight:800}
.special-edition{font:700 clamp(9px,1.1vw,13px)/1.3 "Courier New",monospace;text-transform:uppercase;color:#ecc789;letter-spacing:.13em}
@media(max-width:440px){.brand-home-link{gap:8px;font-size:13px}.special-edition{font-size:9px;letter-spacing:.08em}}
@media(max-width:330px){.special-edition{display:none}}
`;
const css = additional + read("app/christmas.css");
const licenses = [
  "react",
  "react-dom",
  "lucide-react",
  ".pnpm/scheduler@0.27.0/node_modules/scheduler",
].map((x) => [
  path.basename(x),
  fs.readFileSync(path.join(m, x, "LICENSE"), "utf8"),
]);
licenses.push(
  [
    "three@0.160.0",
    fs.readFileSync(path.join(vendor, "three/LICENSE"), "utf8"),
  ],
  ["Lobster", read("public/images/christmas/LICENSE.txt")],
  ["MediaPipe", read("public/christmas-hands/LICENSE.txt")],
);
const lic = licenses.map(([n, l]) => n + "\n" + l).join("\n\n");
const b = (p) => fs.readFileSync(path.join(web, p)),
  enc = (p, type) => "data:" + type + ";base64," + b(p).toString("base64");
const embedded = Object.fromEntries(
  ["convoy", "receiver", "utah", "drift", "rig"].map((key) => [
    "/images/christmas/" + key + ".webp",
    enc("images/christmas/" + key + ".webp", "image/webp"),
  ]),
);
const src = fs.readFileSync("src/lib/christmas.ts", "utf8");
const moduleWishes = src.replace(
  '"econmind.christmas.2026.preview.12847a94.wish"',
  '"econmind.christmas.2026.beta.wish."+document.documentElement.dataset.shelf',
);
const esbuild = require(
  path.join(m, ".pnpm/esbuild@0.28.2/node_modules/esbuild"),
);

const res = await esbuild.build({
  entryPoints: [path.join(root, "entry.tsx")],
  minify: true,
  bundle: true,
  format: "iife",
  target: ["es2022"],
  platform: "browser",
  jsx: "automatic",
  write: false,
  alias: { "@": root },
  legalComments: "none",
  nodePaths: [vendor, m],
  define: {
    "process.env.NODE_ENV": '"production"',
    "process.env.NEXT_PUBLIC_CHRISTMAS_STANDALONE": '"true"',
  },
  tsconfigRaw: { compilerOptions: { jsx: "react-jsx" } },
  plugins: [
    {
      name: "in-memory",
      setup(b) {
        b.onLoad({ filter: /\/lib\/base-path\.ts$/ }, () => ({
          contents:
            "const files=" +
            JSON.stringify(embedded) +
            ";export function withBasePath(p){if(!files[p])throw Error('Unknown scene resource');return files[p]}",
        }));
        b.onLoad({ filter: /\/lib\/christmas\.ts$/ }, () => ({
          contents: moduleWishes,
          loader: "ts",
        }));
      },
    },
  ],
});
const code = res.outputFiles[0].text;
assert(!/supabase|\.rpc\(|MediaRecorder|<\/script/i.test(code));

const prerender = await esbuild.build({
  entryPoints: [path.join(root, "prerender.tsx")],
  bundle: true,
  minify: true,
  write: false,
  jsx: "automatic",
  legalComments: "none",
  alias: { "@": root },
  nodePaths: [vendor, m],
  define: {
    "process.env.NODE_ENV": '"production"',
    "process.env.NEXT_PUBLIC_CHRISTMAS_STANDALONE": '"true"',
  },
  tsconfigRaw: { compilerOptions: { jsx: "react-jsx" } },
  format: "cjs",
  target: "node24",
  platform: "node",
});
fs.writeFileSync("intro.cjs", prerender.outputFiles[0].contents);
const shell = execFileSync(process.execPath, ["intro.cjs"], {
  encoding: "utf8",
});
assert((shell.match(/class="air-sign"/g) || []).length === 3);
const inlineJS = crypto.createHash("sha256").update(code).digest("base64");
const csp =
  "default-src 'none'; base-uri 'none'; form-action 'none'; connect-src blob: data:; script-src 'sha256-" +
  inlineJS +
  "' blob: 'wasm-unsafe-eval'; style-src 'unsafe-inline'; worker-src blob:; media-src blob:; img-src data: blob:; font-src data:";
let styles =
  css.replace(
    "FONT_PATH",
    enc("../components/home/lobster.woff2", "font/woff2"),
  ) +
  "\n" +
  read("intro.css");
for (const [k, v] of Object.entries(embedded))
  styles = styles.replaceAll("." + k, v);
assert(!/url\(["']?\.\//.test(styles));
const mp = ["loader", "model", "runtime", "wasm"]
  .map(
    (x) =>
      '<script type="application/octet-stream" id="mp-' +
      x +
      '">' +
      b("christmas-hands/" + x + ".bin").toString("base64") +
      "</script>",
  )
  .join("\n");
const html =
  '<!doctype html><html lang="en" data-shelf="__PRIVATE_WISH_SHELF__"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="' +
  csp +
  '"><meta name="referrer" content="no-referrer"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Christmas Wishes · EconMind OS</title><style>' +
  styles +
  '</style></head><body data-christmas="on"><div class="visual-pilot"><div class="pilot-content"><header><span class="brand-home-link">EconMind OS</span><span class="special-edition">Christmas Wishes</span></header><main id="root">' +
  shell +
  "</main></div></div>" +
  mp +
  "<script>" +
  code +
  "</script><!-- " +
  lic.replaceAll("--", "—") +
  " --></body></html>";
assert.equal(html.split("__PRIVATE_WISH_SHELF__").length, 2);

fs.writeFileSync("release.episode", html, { mode: 0o600 });
