import { readFileSync } from "node:fs";

import { type Page, expect, test } from "@playwright/test";

import { greenhouseFormUrl, parseGreenhouseQuestions } from "../src/lib/apply/greenhouse";
import { planApplication } from "../src/lib/apply/plan";
import { parseResumeOffline } from "../src/lib/resume/offline";
import { fillGreenhouseForm, submitGreenhouseForm } from "../worker/adapters/greenhouse";
import type { WorkerApi } from "../worker/api";
import { ParkError } from "../worker/errors";
import { processOne } from "../worker/run";

// The practice form is served in place of the real address, so this test never touches the network.
const FORM_URL = greenhouseFormUrl("example-gh", "1001");
const formHtml = readFileSync("fixtures/forms/greenhouse.html", "utf8");

async function openForm(page: Page, html = formHtml) {
  await page.route("https://job-boards.greenhouse.io/**", (route) =>
    route.fulfill({ contentType: "text/html", body: html }),
  );
  await page.goto(FORM_URL);
}

async function samplePlan() {
  const profile = parseResumeOffline(
    readFileSync("fixtures/sample-resume.txt", "utf8"),
    new Date("2026-12-14"),
  );
  const fields = parseGreenhouseQuestions(
    JSON.parse(readFileSync("fixtures/forms/greenhouse-questions.json", "utf8")),
  );
  const plan = await planApplication(
    fields,
    {
      profile,
      answers: {
        work_countries: "Kenya",
        needs_sponsorship: "no",
        notice_period: "One month",
        consent_privacy_notices: "yes",
      },
      job: {
        title: "Senior Backend Engineer",
        companyName: "Example Greenhouse Co",
        location: "Remote - Kenya",
        description: "",
      },
    },
    null,
  );
  return { plan, profile };
}

const chosen = (page: Page, id: string) =>
  page.locator(`.field:has([id="${id}"]) .select__single-value`);

test("fills every planned answer on the practice form and does not submit", async ({ page }) => {
  const { plan, profile } = await samplePlan();
  await openForm(page);

  const result = await fillGreenhouseForm(page, plan.fields, "fixtures/sample-resume.pdf");

  await expect(page.locator("#first_name")).toHaveValue("Jordan");
  await expect(page.locator("#last_name")).toHaveValue("Avery");
  await expect(page.locator("#email")).toHaveValue(profile.email ?? "");
  await expect(page.locator("#question_105")).toHaveValue("One month");
  await expect(chosen(page, "question_102")).toHaveText("No");
  await expect(chosen(page, "question_103")).toHaveText("Yes");
  await expect(chosen(page, "question_104")).toHaveText("Kenya");
  await expect(chosen(page, "question_107")).toHaveText("I agree");
  await expect(chosen(page, "country")).toHaveText("Kenya +254");
  await expect(chosen(page, "candidate-location")).toHaveText("Nairobi, Kenya");
  await expect(chosen(page, "gender")).toHaveText("Decline To Self Identify");
  expect(
    await page.locator("#resume").evaluate((input: HTMLInputElement) => input.files?.[0]?.name),
  ).toBe("sample-resume.pdf");

  // The risky optional question and the cover letter stay empty.
  await expect(page.locator("#question_106")).toHaveValue("");
  expect(result.skipped).toEqual(expect.arrayContaining(["question_106", "cover_letter"]));

  expect(result.submitButtonFound).toBe(true);
  expect(
    await page.evaluate(() => (window as unknown as { __submitted: boolean }).__submitted),
  ).toBe(false);
});

test("parks instead of filling when the page shows a CAPTCHA challenge", async ({ page }) => {
  const { plan } = await samplePlan();
  await openForm(
    page,
    formHtml.replace(
      "</form>",
      '</form><iframe src="about:blank?recaptcha/bframe" style="width:300px;height:300px"></iframe>',
    ),
  );

  const error = await fillGreenhouseForm(page, plan.fields, "fixtures/sample-resume.pdf").catch(
    (caught) => caught,
  );

  expect(error).toBeInstanceOf(ParkError);
  expect((error as ParkError).reason).toBe("captcha");
  await expect(page.locator("#first_name")).toHaveValue("");
});

test("parks on a login page and on a page with no form", async ({ page }) => {
  const { plan } = await samplePlan();

  await openForm(page, '<form><input id="first_name"><input type="password"></form>');
  await expect(
    fillGreenhouseForm(page, plan.fields, "fixtures/sample-resume.pdf"),
  ).rejects.toMatchObject({ reason: "login_wall" });

  await page.unroute("https://job-boards.greenhouse.io/**");
  await openForm(page, "<h1>This job is no longer open</h1>");
  await expect(
    fillGreenhouseForm(page, plan.fields, "fixtures/sample-resume.pdf"),
  ).rejects.toMatchObject({ reason: "unexpected_page" });
});

test("parks when the page lacks an option the plan expects", async ({ page }) => {
  const { plan } = await samplePlan();
  await openForm(page, formHtml.replace('data-v="Kenya">Kenya<', 'data-v="Kenia">Kenia<'));

  await expect(
    fillGreenhouseForm(page, plan.fields, "fixtures/sample-resume.pdf"),
  ).rejects.toMatchObject({ reason: "no_matching_option" });
  expect(
    await page.evaluate(() => (window as unknown as { __submitted: boolean }).__submitted),
  ).toBe(false);
});

// Real submission. Everything below runs against the made-up practice form only: the real
// address is replaced before any request leaves the browser, and ALLOW_REAL_SUBMIT is never set.

type Report = Parameters<WorkerApi["report"]>[0];

async function fakeApi(submit: boolean) {
  const { plan } = await samplePlan();
  const reports: Report[] = [];
  const api: WorkerApi = {
    next: async () => ({
      kind: "job",
      applicationId: "00000000-0000-4000-8000-000000000001",
      platform: "greenhouse",
      formUrl: FORM_URL,
      title: "Senior Backend Engineer",
      companyName: "Example Greenhouse Co",
      fields: plan.fields,
      resumeFilename: "sample-resume.pdf",
      submit,
    }),
    resume: async () => new Uint8Array(readFileSync("fixtures/sample-resume.pdf")),
    plan: async () => ({ kind: "parked" }),
    report: async (result) => void reports.push(result),
  };
  return { api, reports };
}

const submitCount = (page: Page) =>
  page.evaluate(() => (window as unknown as { __submitCount?: number }).__submitCount ?? 0);

for (const [name, serverAllows, workerAllows] of [
  ["neither switch is on", false, false],
  ["only the web app's switch is on", true, false],
  ["only the worker's switch is on", false, true],
] as const) {
  test(`submit is not pressed when ${name}`, async ({ context }) => {
    await context.route("https://job-boards.greenhouse.io/**", (route) =>
      route.fulfill({ contentType: "text/html", body: formHtml }),
    );
    const { api, reports } = await fakeApi(serverAllows);
    let pressed = 0;
    await context.exposeBinding("__pressed", () => void pressed++);
    await context.addInitScript(() => {
      document.addEventListener(
        "submit",
        () => (window as unknown as { __pressed: () => void }).__pressed(),
        true,
      );
    });

    const outcome = await processOne(api, context, { allowSubmit: workerAllows });

    expect(outcome).toMatchObject({ kind: "done", outcome: "filled" });
    expect(reports.map((report) => report.outcome)).toEqual(["filled"]);
    expect(pressed).toBe(0);
  });
}

test("with both switches on, submit is pressed exactly once and the confirmation is awaited", async ({
  context,
}) => {
  await context.route("https://job-boards.greenhouse.io/**", (route) =>
    route.fulfill({ contentType: "text/html", body: formHtml }),
  );
  const { api, reports } = await fakeApi(true);
  let pressed = 0;
  await context.exposeBinding("__pressed", () => void pressed++);
  await context.addInitScript(() => {
    document.addEventListener(
      "submit",
      () => (window as unknown as { __pressed: () => void }).__pressed(),
      true,
    );
  });

  const outcome = await processOne(api, context, { allowSubmit: true });

  expect(outcome).toMatchObject({ kind: "done", outcome: "submitted" });
  expect(reports.map((report) => report.outcome)).toEqual(["submitted"]);
  expect(reports[0]?.screenshot?.byteLength).toBeGreaterThan(1000);
  expect(pressed).toBe(1);
});

test("a submit with no confirmation is reported as unconfirmed and not pressed again", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const { plan } = await samplePlan();
  await page.addInitScript(() => {
    (window as unknown as { __silent: boolean }).__silent = true;
  });
  await openForm(page);
  await fillGreenhouseForm(page, plan.fields, "fixtures/sample-resume.pdf");

  await expect(submitGreenhouseForm(page)).rejects.toMatchObject({ reason: "submit_unconfirmed" });
  expect(await submitCount(page)).toBe(1);
});
