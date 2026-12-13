// Runs the OpenNext Cloudflare CLI with DEPLOY_TARGET set, on any shell.
// Usage: node scripts/cf.mjs build | deploy | preview
import { spawnSync } from "node:child_process";

const result = spawnSync("pnpm", ["exec", "opennextjs-cloudflare", ...process.argv.slice(2)], {
  stdio: "inherit",
  shell: true,
  env: { ...process.env, DEPLOY_TARGET: "cloudflare" },
});

process.exit(result.status ?? 1);
