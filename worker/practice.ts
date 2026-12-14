import { readFile } from "node:fs/promises";

import type { BrowserContext } from "playwright";

const PRACTICE_FORMS: Record<string, string> = {
  "job-boards.greenhouse.io": "fixtures/forms/greenhouse.html",
  "jobs.lever.co": "fixtures/forms/lever.html",
  "jobs.ashbyhq.com": "fixtures/forms/ashby.html",
};

/**
 * Practice mode, for demos and rehearsals: every request to a job site is answered with a
 * made-up form from fixtures/forms, and anything else on those hosts is blocked. No request
 * reaches a real employer.
 */
export async function servePracticeForms(context: BrowserContext): Promise<void> {
  for (const [host, file] of Object.entries(PRACTICE_FORMS)) {
    await context.route(`https://${host}/**`, async (route) => {
      if (route.request().resourceType() !== "document") return route.abort();
      return route.fulfill({ contentType: "text/html", body: await readFile(file, "utf8") });
    });
  }
}
