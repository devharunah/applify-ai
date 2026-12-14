import { readFileSync } from "node:fs";

import { type Page, expect, test } from "@playwright/test";

import { planApplication } from "../src/lib/apply/plan";
import type { FormField, PlannedField } from "../src/lib/apply/types";
import { parseResumeOffline } from "../src/lib/resume/offline";
import { fillLeverForm, readLeverFields, submitLeverForm } from "../worker/adapters/lever";
import type { WorkerApi } from "../worker/api";
import { processOne } from "../worker/run";

// The practice form is served in place of the real address, so these tests never touch the network.
const FORM_URL = "https://jobs.lever.co/example-lever/aaaa1111/apply";
const formHtml = readFileSync("fixtures/forms/lever.html", "utf8");
const CARD = "cards[11111111-1111-4111-8111-111111111111]";

const profile = parseResumeOffline(
  readFileSync("fixtures/sample-resume.txt", "utf8"),
  new Date("2026-12-14"),
);

const plan = (fields: FormField[]) =>
  planApplication(
    fields,
    {
      profile,
      answers: { work_countries: "Kenya", needs_sponsorship: "no" },
      job: {
        title: "Senior Software Engineer, Payments",
        companyName: "Example Lever Co",
        location: "Nairobi, Kenya",
        description: "",
      },
    },
    null,
  );

async function openForm(page: Page, html = formHtml) {
  await page.route("https://jobs.lever.co/**", (route) =>
    route.fulfill({ contentType: "text/html", body: html }),
  );
  await page.goto(FORM_URL);
}

const named = (page: Page, name: string) => page.locator(`[name="${name}"]`);

test("reads every question off the page, with its type, choices and whether it is required", async ({
  page,
}) => {
  await openForm(page);

  const fields = await readLeverFields(page);

  expect(fields.map((field) => [field.id, field.type, field.required])).toEqual([
    ["resume", "file", true],
    ["name", "text", true],
    ["email", "text", true],
    ["phone", "text", false],
    ["location", "autocomplete", true],
    ["org", "text", false],
    ["urls[LinkedIn]", "text", false],
    ["urls[GitHub]", "text", false],
    [`${CARD}[field0]`, "multiselect", true],
    [`${CARD}[field1]`, "select", true],
    [`${CARD}[field2]`, "select", true],
    [`${CARD}[field3]`, "select", true],
    [`${CARD}[field4]`, "textarea", false],
    ["eeo[gender]", "select", false],
  ]);
  expect(fields.find((field) => field.id === "name")?.label).toBe("Full name");
  expect(fields.find((field) => field.id === `${CARD}[field0]`)?.options).toEqual([
    "English (ENG)",
    "Spanish (SPA)",
    "Swahili (SWA)",
    "French (FRA)",
  ]);
  expect(fields.find((field) => field.id === `${CARD}[field3]`)?.options).toEqual([
    "LinkedIn",
    "Company website",
    "Referral",
  ]);
});

test("fills the practice form from what it read, and does not submit", async ({ page }) => {
  await openForm(page);
  const planned = await plan(await readLeverFields(page));
  expect(planned.parkQuestion).toBeUndefined();
  expect(planned.status).toBe("ready");

  const result = await fillLeverForm(page, planned.fields, "fixtures/sample-resume.pdf");

  await expect(named(page, "name")).toHaveValue("Jordan Avery");
  await expect(named(page, "email")).toHaveValue(profile.email ?? "");
  await expect(named(page, "location")).toHaveValue("Nairobi, Kenya");
  await expect(named(page, "selectedLocation")).toHaveValue("Nairobi, Kenya");
  await expect(named(page, "urls[LinkedIn]")).toHaveValue(/linkedin\.com/);
  await expect(page.locator(`[name="${CARD}[field1]"][value="Yes"]`)).toBeChecked();
  await expect(page.locator(`[name="${CARD}[field2]"][value="No"]`)).toBeChecked();
  await expect(named(page, `${CARD}[field3]`)).toHaveValue("Company website");
  await expect(named(page, "eeo[gender]")).toHaveValue("Decline to self-identify");
  await expect(named(page, `${CARD}[field4]`)).toHaveValue("");

  // Only the languages the resume lists are ticked.
  const ticked = await page
    .locator(`[name="${CARD}[field0]"]:checked`)
    .evaluateAll((boxes) => boxes.map((box) => (box as HTMLInputElement).value));
  expect(ticked.length).toBeGreaterThan(0);
  expect(
    ticked.every((value) =>
      profile.languages.some((language) => value.startsWith(language.split(" ")[0] ?? "")),
    ),
  ).toBe(true);

  expect(result.submitButtonFound).toBe(true);
  expect(
    await page.evaluate(() => (window as unknown as { __submitCount: number }).__submitCount),
  ).toBe(0);
});

test("parks on a CAPTCHA challenge, a login page and a page with no form", async ({ page }) => {
  await openForm(
    page,
    formHtml.replace(
      "</form>",
      '</form><iframe title="hCaptcha challenge" src="about:blank" style="width:300px;height:300px"></iframe>',
    ),
  );
  await expect(readLeverFields(page)).rejects.toMatchObject({ reason: "captcha" });

  await page.unroute("https://jobs.lever.co/**");
  await openForm(page, '<form><input name="name"><input type="password"></form>');
  await expect(readLeverFields(page)).rejects.toMatchObject({ reason: "login_wall" });

  await page.unroute("https://jobs.lever.co/**");
  await openForm(page, "<h1>Sorry, we could not find that posting</h1>");
  await expect(readLeverFields(page)).rejects.toMatchObject({ reason: "unexpected_page" });
});

test("the worker reads the page, asks for a plan, and stops when the plan is parked", async ({
  context,
}) => {
  await context.route("https://jobs.lever.co/**", (route) =>
    route.fulfill({ contentType: "text/html", body: formHtml }),
  );
  const sent: FormField[][] = [];
  const reports: string[] = [];
  const api = (
    answer: (
      fields: FormField[],
    ) => Promise<{ kind: "plan"; fields: PlannedField[] } | { kind: "parked" }>,
  ): WorkerApi => ({
    next: async () => ({
      kind: "job",
      applicationId: "00000000-0000-4000-8000-000000000002",
      platform: "lever",
      formUrl: FORM_URL,
      title: "Senior Software Engineer, Payments",
      companyName: "Example Lever Co",
      fields: null,
      resumeFilename: "sample-resume.pdf",
      submit: false,
    }),
    resume: async () => new Uint8Array(readFileSync("fixtures/sample-resume.pdf")),
    plan: async (_id, fields) => {
      sent.push(fields);
      return answer(fields);
    },
    report: async (result) => void reports.push(result.outcome),
  });

  const filled = await processOne(
    api(async (fields) => ({ kind: "plan", fields: (await plan(fields)).fields })),
    context,
  );
  expect(filled).toMatchObject({ kind: "done", outcome: "filled" });
  expect(sent[0]).toHaveLength(14);
  expect(reports).toEqual(["filled"]);

  // A parked plan was already recorded by the web app: the worker types nothing and reports nothing more.
  const parked = await processOne(
    api(async () => ({ kind: "parked" })),
    context,
  );
  expect(parked).toMatchObject({ kind: "done", outcome: "parked" });
  expect(reports).toEqual(["filled"]);
});

test("submit is pressed once; no confirmation means unconfirmed", async ({ page }) => {
  test.setTimeout(60_000);
  await openForm(page);
  await submitLeverForm(page);
  expect(
    await page.evaluate(() => (window as unknown as { __submitCount: number }).__submitCount),
  ).toBe(1);

  // A page that never confirms: the filled form is submitted once and reported as unconfirmed.
  await page.addInitScript(() => {
    (window as unknown as { __silent: boolean }).__silent = true;
  });
  await page.goto(FORM_URL);
  const planned = await plan(await readLeverFields(page));
  await fillLeverForm(page, planned.fields, "fixtures/sample-resume.pdf");
  await expect(submitLeverForm(page)).rejects.toMatchObject({ reason: "submit_unconfirmed" });
  expect(
    await page.evaluate(() => (window as unknown as { __submitCount: number }).__submitCount),
  ).toBe(1);
});
