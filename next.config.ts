import type { NextConfig } from "next";

const forCloudflare = process.env["DEPLOY_TARGET"] === "cloudflare";

const nextConfig: NextConfig = {
  // Generates route types into .next/types, so a typo in a `Link href` or a
  // `router.push` is a compile error rather than a 404 someone finds later.
  typedRoutes: true,
  // The embedded Postgres used outside production ships WebAssembly; let Node load it as is.
  serverExternalPackages: ["@electric-sql/pglite", "unpdf"],
  // The Cloudflare build swaps the embedded Postgres for a stub: it is megabytes of
  // WebAssembly the Worker never needs, because production always has DATABASE_URL.
  ...(forCloudflare
    ? { turbopack: { resolveAlias: { "@/lib/db/local": "./src/lib/db/local-stub.ts" } } }
    : {}),
  experimental: {
    // Types the environment variables the dev server loaded, which gives
    // `requireEnv` callers real completions instead of a bare string.
    typedEnv: true,
  },
};

export default nextConfig;
