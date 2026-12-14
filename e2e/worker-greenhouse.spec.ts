import { readFileSync } from "node:fs";

import { type Page, expect, test } from "@playwright/test";

import { greenhouseFormUrl, parseGreenhouseQuestions } from "../src/lib/apply/greenhouse";
import { planApplication } from "../src/lib/apply/plan";
import { parseResumeOffline } from "../src/lib/resume/offline";
import { fillGreenhouseForm } from "../worker/adapters/greenhouse";
import { ParkError } from "../worker/errors";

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
