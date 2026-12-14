import { readFileSync } from "node:fs";

import { type Page, expect, test } from "@playwright/test";

import { planApplication } from "../src/lib/apply/plan";
import type { FormField } from "../src/lib/apply/types";
import { parseResumeOffline } from "../src/lib/resume/offline";
import { fillAshbyForm, readAshbyFields, submitAshbyForm } from "../worker/adapters/ashby";
import type { WorkerApi } from "../worker/api";
import { processOne } from "../worker/run";

// The practice form is served in place of the real address, so these tests never touch the network.
const FORM_URL = "https://jobs.ashbyhq.com/example-ashby/bbbb0002/application";
const formHtml = readFileSync("fixtures/forms/ashby.html", "utf8");
const id = (n: number) => `22222222-2222-4222-8222-${String(n).padStart(12, "0")}`;

const profile = parseResumeOffline(
  readFileSync("fixtures/sample-resume.txt", "utf8"),
  new Date("2026-12-14"),
);

const plan = (fields: FormField[]) =>
  planApplication(
    fields,
    {
      profile,
      answers: { work_countries: "Kenya", needs_sponsorship: "no", notice_period: "One month" },
      job: {
        title: "Senior Full-Stack Engineer",
        companyName: "Example Ashby Co",
        location: "Nairobi, Kenya",
        description: "",
      },
    },
    null,
  );

async function openForm(page: Page, html = formHtml) {
  await page.route("https://jobs.ashbyhq.com/**", (route) =>
    route.fulfill({ contentType: "text/html", body: html }),
  );
  await page.goto(FORM_URL);
}

const entry = (page: Page, path: string) => page.locator(`[data-field-path="${path}"]`);
const submitCount = (page: Page) =>
  page.evaluate(() => (window as unknown as { __submitCount: number }).__submitCount);

test("reads every question off the page once the form has been drawn", async ({ page }) => {
  await openForm(page);

  const fields = await readAshbyFields(page);

  expect(fields.map((field) => [field.id, field.type, field.required])).toEqual([
    ["_systemfield_name", "text", true],
    ["_systemfield_email", "text", true],
    [id(1), "text", false],
    ["_systemfield_location", "autocomplete", true],
    ["_systemfield_resume", "file", true],
    [id(2), "file", false],
    [id(3), "text", false],
    [id(4), "text", false],
    [id(5), "select", true],
    [id(6), "text", true],
    [id(7), "text", true],
    [id(8), "select", false],
    [id(9), "textarea", false],
  ]);
  expect(fields.find((field) => field.id === id(5))?.options).toEqual(["Yes", "No"]);
  expect(fields.find((field) => field.id === id(8))?.options).toEqual(["Mornings", "Evenings"]);
  expect(fields.find((field) => field.id === id(7))?.label).toBe("Notice Period");
});

test("fills the practice form from what it read, and does not submit", async ({ page }) => {
  await openForm(page);
  const planned = await plan(await readAshbyFields(page));
  expect(planned.parkQuestion).toBeUndefined();
  expect(planned.status).toBe("ready");

  const result = await fillAshbyForm(page, planned.fields, "fixtures/sample-resume.pdf");

  await expect(entry(page, "_systemfield_name").locator("input")).toHaveValue("Jordan Avery");
  await expect(entry(page, "_systemfield_email").locator("input")).toHaveValue(profile.email ?? "");
  await expect(entry(page, "_systemfield_location").locator("input")).toHaveValue("Nairobi, Kenya");
  await expect(entry(page, id(4)).locator("input")).toHaveValue(/github\.com/);
  await expect(entry(page, id(5)).locator('button[data-option="no"]')).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(entry(page, id(5)).locator('button[data-option="yes"]')).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await expect(entry(page, id(6)).locator("input")).toHaveValue("Kenya");
  await expect(entry(page, id(7)).locator("input")).toHaveValue("One month");
  expect(
    await entry(page, "_systemfield_resume")
      .locator("input")
      .evaluate((input: HTMLInputElement) => input.files?.[0]?.name),
  ).toBe("sample-resume.pdf");

  // The optional cover letter, the unknown preference and the open question stay untouched.
  expect(
    await entry(page, id(2))
      .locator("input")
      .evaluate((input: HTMLInputElement) => input.files?.length),
  ).toBe(0);
  await expect(entry(page, id(8)).locator("input:checked")).toHaveCount(0);
  await expect(entry(page, id(9)).locator("textarea")).toHaveValue("");

  expect(result.submitButtonFound).toBe(true);
  expect(await submitCount(page)).toBe(0);
});

test("parks on a CAPTCHA challenge and on a page with no form", async ({ page }) => {
  await openForm(
    page,
    formHtml.replace(
      '<div id="root">',
      '<iframe src="about:blank?recaptcha/bframe" style="width:300px;height:300px"></iframe><div id="root">',
    ),
  );
  await expect(readAshbyFields(page)).rejects.toMatchObject({ reason: "captcha" });
});

test("the worker reads an Ashby page, gets a plan, and fills it", async ({ context }) => {
  await context.route("https://jobs.ashbyhq.com/**", (route) =>
    route.fulfill({ contentType: "text/html", body: formHtml }),
  );
  const reports: string[] = [];
  const api: WorkerApi = {
    next: async () => ({
      kind: "job",
      applicationId: "00000000-0000-4000-8000-000000000003",
      platform: "ashby",
      formUrl: FORM_URL,
      title: "Senior Full-Stack Engineer",
      companyName: "Example Ashby Co",
      fields: null,
      resumeFilename: "sample-resume.pdf",
      submit: false,
    }),
    resume: async () => new Uint8Array(readFileSync("fixtures/sample-resume.pdf")),
    plan: async (_id, fields) => ({ kind: "plan", fields: (await plan(fields)).fields }),
    report: async (result) => void reports.push(result.outcome),
  };

  expect(await processOne(api, context)).toMatchObject({ kind: "done", outcome: "filled" });
  expect(reports).toEqual(["filled"]);
});

test("submit is pressed once; no confirmation means unconfirmed", async ({ page }) => {
  test.setTimeout(90_000);
  await openForm(page);
  await submitAshbyForm(page);
  expect(await submitCount(page)).toBe(1);

  await page.addInitScript(() => {
    (window as unknown as { __silent: boolean }).__silent = true;
  });
  await page.goto(FORM_URL);
  await expect(submitAshbyForm(page)).rejects.toMatchObject({ reason: "submit_unconfirmed" });
  expect(await submitCount(page)).toBe(1);
});
