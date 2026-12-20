import { defineConfig, devices } from "@playwright/test";

const isCI = Boolean(process.env["CI"]);
// E2E_PORT moves the test server off 3000 when something else is already using it.
const port = process.env["E2E_PORT"] || "3000";
const origin = `http://localhost:${port}`;

export default defineConfig({
  testDir: "./e2e",
  // Spec files that write share one signed-in test user, so they must not run side by side.
  fullyParallel: false,
  workers: 1,
  forbidOnly: isCI,
  retries: isCI ? 2 : 0,
  reporter: [["list"], ["html", { open: "never" }]],
  // Signs the made-up test user in once; every spec starts from that session.
  globalSetup: "./e2e/global-setup.ts",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: origin,
    storageState: "local-data/e2e-auth.json",
  },
  webServer: {
    command: "pnpm build && pnpm start",
    url: `${origin}/api/health`,
    timeout: 180_000,
    reuseExistingServer: !isCI,
    // No connection string here on purpose: the tests run on a throwaway embedded Postgres.
    env: {
      DATABASE_URL: "",
      // Blank on purpose: a real key or switch in .env.local must never reach the tests.
      OPENAI_API_KEY: "",
      ALLOW_REAL_SUBMIT: "",
      RESEND_API_KEY: "",
      SIGNUP_ALLOWED_EMAILS: "",
      REQUIRE_SIGNUP_ALLOWLIST: "",
      ALLOW_LOCAL_DB: "true",
      LOCAL_DB_DIR: "local-data/pglite-e2e",
      LOCAL_FILES_DIR: "local-data/files-e2e",
      JOB_FEEDS: "fixtures",
      // Made-up values: they only guard this throwaway test server.
      WORKER_TOKEN: "local-test-worker-token",
      BETTER_AUTH_SECRET: "e2e-only-secret-for-the-throwaway-test-server-0123456789",
      BETTER_AUTH_URL: origin,
      PORT: port,
      // Tests sign in more often than the production rate limit allows.
      DISABLE_AUTH_RATE_LIMIT: "true",
    },
  },
});
