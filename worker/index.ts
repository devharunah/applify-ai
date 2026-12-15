// The application worker. Run it on a laptop next to the web app:
//   pnpm worker
// By default it fills forms in dry-run: answers go on the page, a screenshot is saved, and
// submit is not pressed. Submit is pressed only when ALLOW_REAL_SUBMIT=true is set for this
// worker AND for the web app.
import { chromium } from "playwright";

import { requireEnv } from "@/lib/env";

import { createWorkerApi } from "./api";
import { servePracticeForms } from "./practice";
import { processOne, spacingMs } from "./run";

const log = (message: string) => process.stdout.write(`${new Date().toISOString()} ${message}\n`);

async function main() {
  const api = createWorkerApi(
    process.env["APP_URL"] || "http://localhost:3000",
    requireEnv("WORKER_TOKEN"),
  );
  const spacing = Number(process.env["WORKER_SPACING_SECONDS"] || 90);
  const practice = process.env["WORKER_PRACTICE"] === "true";
  const publicLog = process.env["WORKER_PUBLIC_LOG"] === "true";
  // A hosted run has a time limit. Stop taking new forms well before it, so no form is cut off.
  const budgetMinutes = Number(process.env["WORKER_MAX_MINUTES"] || 0);
  const stopAt = budgetMinutes > 0 ? Date.now() + budgetMinutes * 60_000 : Number.POSITIVE_INFINITY;
  // Practice mode never submits, whatever else is set.
  const allowSubmit = !practice && process.env["ALLOW_REAL_SUBMIT"] === "true";
  if (practice)
    log("Practice mode: job sites are replaced by the made-up forms in fixtures/forms.");
  log(
    allowSubmit
      ? "REAL SUBMISSION is allowed by this worker. Forms are sent if the web app allows it too."
      : "Dry-run: nothing will be submitted.",
  );
  const browser = await chromium.launch({ headless: process.env["WORKER_HEADED"] !== "true" });

  try {
    for (;;) {
      if (Date.now() >= stopAt) {
        log(`Time budget of ${budgetMinutes} minutes used; the next run carries on.`);
        break;
      }
      const context = await browser.newContext();
      if (practice) await servePracticeForms(context);
      const outcome = await processOne(api, context, { allowSubmit }).finally(() =>
        context.close(),
      );

      if (outcome.kind === "idle") {
        log(`Nothing more to do (${outcome.reason}).`);
        break;
      }
      // A hosted run's log is public: there it says what happened, never which job.
      log(publicLog ? outcome.outcome : `${outcome.outcome}: ${outcome.title}`);
      await new Promise((resolve) => setTimeout(resolve, spacingMs(spacing)));
    }
  } finally {
    await browser.close();
  }
}

main().then(
  () => process.exit(0),
  (error) => {
    process.stderr.write(`${error instanceof Error ? error.message : error}\n`);
    process.exit(1);
  },
);
