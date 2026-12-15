import { readFileSync } from "node:fs";

import { expect, test } from "@playwright/test";

import { createWorkerApi } from "../worker/api";
import { processOne, spacingMs } from "../worker/run";

const TOKEN = "local-test-worker-token";
const formHtml = readFileSync("fixtures/forms/greenhouse.html", "utf8");

test.describe.configure({ mode: "serial" });

test("the worker API refuses callers without the token", async ({ request }) => {
  expect((await request.post("/api/worker/next")).status()).toBe(401);
  expect(
    (
      await request.post("/api/worker/next", { headers: { authorization: "Bearer wrong" } })
    ).status(),
  ).toBe(401);
  expect((await request.get("/api/worker/resume")).status()).toBe(401);
  expect(
    (
      await request.post("/api/worker/result", {
        multipart: { applicationId: "x", outcome: "filled" },
      })
    ).status(),
  ).toBe(401);
  expect((await request.post("/api/worker/plan", { data: {} })).status()).toBe(401);

  const headers = { authorization: `Bearer ${TOKEN}` };
  expect(
    (
      await request.post("/api/worker/plan", {
        headers,
        data: { applicationId: "nope", fields: [] },
      })
    ).status(),
  ).toBe(400);
  const unknown = { applicationId: "00000000-0000-4000-8000-000000000009", fields: [] };
  expect((await request.post("/api/worker/plan", { headers, data: unknown })).status()).toBe(409);
});

test("queued jobs are filled in dry-run, one by one, until the queue is empty", async ({
  page,
  browser,
  baseURL,
}) => {
  // Set up: resume, answers, jobs, scores.
  await page.goto("/resume");
  await page.getByLabel("Resume file").setInputFiles("fixtures/sample-resume.pdf");
  await expect(page).toHaveURL(/\/profile/);

  await page.goto("/questions");
  await page.locator('[name="work_countries"]').fill("Kenya, Uganda");
  await page.locator('[name="needs_sponsorship"][value="no"]').check();
  await page.locator('[name="work_mode"]').selectOption("Any");
  await page.locator('[name="target_roles"]').fill("Software Engineer, Backend Engineer");
  await page.locator('[name="min_salary"]').fill("");
  await page.locator('[name="notice_period"]').fill("One month");
  // Keep this run to the one Greenhouse job; the Lever and Ashby paths have their own tests.
  await page.locator('[name="excluded_companies"]').fill("Example Lever Co\nExample Ashby Co");
  await page.locator('[name="over_18"][value="yes"]').check();
  await page.locator('[name="consent_privacy_notices"][value="yes"]').check();
  await page.getByRole("button", { name: "Save answers" }).click();
  await expect(page.getByText("Answers saved.")).toBeVisible();

  await page.goto("/jobs");
  await page.getByRole("button", { name: "Refresh jobs" }).click();
  await page.getByRole("button", { name: "Score jobs" }).click();
  await page.getByRole("button", { name: "Queue matches" }).click();
  await expect(page.getByText(/Queued 1 job\(s\)/)).toBeVisible();

  // The worker, with the practice form served in place of the real address.
  const api = createWorkerApi(baseURL ?? "", TOKEN);
  const context = await browser.newContext();
  await context.route("https://job-boards.greenhouse.io/**", (route) =>
    route.fulfill({ contentType: "text/html", body: formHtml }),
  );
  let submitted = false;
  context.on("request", (request) => {
    if (request.method() !== "GET" && request.url().includes("greenhouse")) submitted = true;
  });

  expect(await processOne(api, context)).toEqual({
    kind: "done",
    outcome: "filled",
    title: "Senior Backend Engineer",
  });
  expect(await processOne(api, context)).toEqual({ kind: "idle", reason: "empty" });
  expect(submitted).toBe(false);
  await context.close();

  // The dashboard shows the dry run, every answer, and the screenshot.
  await page.goto("/applications");
  await expect(page.locator('[data-status="dry_run"]')).toHaveText("1");
  await expect(page.getByTestId("applications").locator("li")).toHaveCount(1);
  await page.getByRole("link", { name: "Senior Backend Engineer" }).click();
  await expect(page.getByText("Submit was not pressed, so nothing was sent.")).toBeVisible();
  const log = page.getByTestId("answer-log");
  await expect(log).toContainText("Will you now or in the future require sponsorship for a visa?");
  await expect(log).toContainText("One month");
  await expect(log).toContainText("(your resume file)");
  await expect(log).toContainText("Not guessed");
  const shot = page.getByAltText("Screenshot of the filled application form");
  await expect(shot).toBeVisible();
  expect(await shot.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(100);

  await page.goto("/applications?status=parked");
  await expect(page.getByText("No applications with this status.")).toBeVisible();
  expect((await page.request.get("/api/applications/not-an-id/screenshot")).status()).toBe(404);

  await page.goto("/jobs");
  // Queueing again finds nothing new: the job already has an application.
  await page.getByRole("button", { name: "Queue matches" }).click();
  await expect(page.getByText(/Queued 0 job\(s\)/)).toBeVisible();
});

test("a parked question is answered once in the dashboard and the job goes back in the queue", async ({
  page,
  browser,
  baseURL,
}) => {
  // Widen the search so the San Francisco job qualifies. Its form asks about security clearance.
  await page.goto("/questions");
  await page.locator('[name="preferred_locations"]').fill("San Francisco");
  await page.locator('[name="min_match_score"]').fill("30");
  await page.getByRole("button", { name: "Save answers" }).click();
  await expect(page.getByText("Answers saved.")).toBeVisible();

  await page.goto("/jobs");
  await page.getByRole("button", { name: "Score jobs" }).click();
  await page.getByRole("button", { name: "Queue matches" }).click();
  await expect(page.getByText(/Queued 1 job\(s\)/)).toBeVisible();

  // The worker gets nothing to fill: the job is parked before any browser page opens.
  const context = await browser.newContext();
  expect(await processOne(createWorkerApi(baseURL ?? "", TOKEN), context)).toEqual({
    kind: "idle",
    reason: "empty",
  });
  expect(context.pages()).toHaveLength(0);
  await context.close();

  await page.goto("/applications?status=parked");
  await expect(page.locator('[data-status="parked"]')).toHaveText("1");
  // The first question it would not guess: the job's location names no country.
  await expect(page.getByText(/“Are you legally authorized to work in the country/)).toBeVisible();
  await page.getByRole("link", { name: "Software Engineer", exact: true }).click();

  await page.getByLabel(/Are you legally authorized to work/).selectOption("No");
  await page.getByLabel("Do you hold an active security clearance?").selectOption("No");
  await page.getByRole("button", { name: "Save and requeue" }).click();
  await expect(page.getByText(/1 application\(s\) went back in the queue/)).toBeVisible();

  await page.goto("/applications");
  await expect(page.locator('[data-status="parked"]')).toHaveText("0");
  await expect(page.locator('[data-status="queued"]')).toHaveText("1");
});

test("settings: pause stops the worker, and delete-my-data removes everything", async ({
  page,
  browser,
  baseURL,
}) => {
  await page.goto("/settings");
  await expect(page.getByTestId("submit-mode")).toContainText("submit is never pressed");
  // Tests never allow real submission, so there is no switch to turn it on.
  await expect(page.getByRole("switch", { name: "Send applications to employers" })).toHaveCount(0);
  await expect(page.getByTestId("later-answers")).toContainText(
    "Do you hold an active security clearance?",
  );

  await page.getByRole("button", { name: "Pause applying" }).click();
  await expect(page.getByText("Paused", { exact: true })).toBeVisible();
  const context = await browser.newContext();
  expect(await processOne(createWorkerApi(baseURL ?? "", TOKEN), context)).toEqual({
    kind: "idle",
    reason: "paused",
  });
  await context.close();
  await page.getByRole("button", { name: "Resume applying" }).click();
  await expect(page.getByText("Running", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Delete everything" }).click();
  await expect(page.getByText("Type DELETE in capitals to confirm.")).toBeVisible();
  await page.getByLabel("Type DELETE to confirm").fill("DELETE");
  await page.getByRole("button", { name: "Delete everything" }).click();
  await expect(page.getByText("Everything about you has been deleted.")).toBeVisible();

  await page.goto("/applications");
  await expect(page.getByText(/Nothing here yet/)).toBeVisible();
  expect((await page.request.get("/api/resume")).status()).toBe(404);
  expect(
    (
      await page.request.get("/api/worker/resume", {
        headers: { authorization: `Bearer ${TOKEN}` },
      })
    ).status(),
  ).toBe(404);
});

test("the pause between applications stays within a quarter of the setting", () => {
  expect(spacingMs(90, 0)).toBe(67_500);
  expect(spacingMs(90, 1)).toBe(112_500);
});
