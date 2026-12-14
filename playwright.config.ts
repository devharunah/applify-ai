import { defineConfig, devices } from "@playwright/test";

const isCI = Boolean(process.env["CI"]);

export default defineConfig({
  testDir: "./e2e",
  // The app holds one user's data, so spec files that write must not run side by side.
  fullyParallel: false,
  workers: 1,
  forbidOnly: isCI,
  retries: isCI ? 2 : 0,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    ...devices["Desktop Chrome"],
    baseURL: "http://127.0.0.1:3000",
  },
  webServer: {
    command: "pnpm build && pnpm start",
    url: "http://127.0.0.1:3000",
    timeout: 180_000,
    reuseExistingServer: !isCI,
    // No connection string here on purpose: the tests run on a throwaway embedded Postgres.
    env: {
      DATABASE_URL: "",
      // Blank on purpose: a real key or switch in .env.local must never reach the tests.
      OPENAI_API_KEY: "",
      ALLOW_REAL_SUBMIT: "",
      ALLOW_LOCAL_DB: "true",
      LOCAL_DB_DIR: "local-data/pglite-e2e",
      LOCAL_FILES_DIR: "local-data/files-e2e",
      JOB_FEEDS: "fixtures",
      // A made-up value: it only guards the worker API of this throwaway test server.
      WORKER_TOKEN: "local-test-worker-token",
    },
  },
});
