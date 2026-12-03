import type { NextConfig } from "next";

const isGitHubPages = process.env.GITHUB_PAGES === "true";

// Single source of truth for the site's sub-path prefix. It must stay in sync
// with lib/base-path.ts so public-asset URLs are prefixed consistently. Leave
// unset (or empty) for local development or a custom domain served from the root.
const basePath = (
  process.env.NEXT_PUBLIC_BASE_PATH
  ?? (isGitHubPages ? "/econmind-os" : "")
).replace(/\/+$/, "");

// GitHub Pages exports the public site only. A local preview can proxy the
// protected routes to the separately running Beta server.
const betaPort = !isGitHubPages && process.env.NODE_ENV === "development"
  ? process.env.ECONMIND_BETA_LOCAL_PORT
  : undefined;
const betaProxy = betaPort && /^\d{4,5}$/.test(betaPort) ? `http://127.0.0.1:${betaPort}` : null;

const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_ECONMIND_BETA_ENTRY: betaProxy ? "true" : "false" },
  ...(betaProxy ? {
    async rewrites() {
      return [{ source: "/beta/:path*", destination: `${betaProxy}/beta/:path*` }];
    },
  } : {}),
  reactStrictMode: true,
  turbopack: {
    root: process.cwd(),
  },
  ...(isGitHubPages
    ? {
        output: "export",
        basePath,
        assetPrefix: basePath ? `${basePath}/` : undefined,
        trailingSlash: true,
        images: { unoptimized: true },
      }
    : {}),
};

export default nextConfig;
