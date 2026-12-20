import { expect, test } from "@playwright/test";

test.describe.configure({ mode: "serial" });

test("refreshing pulls jobs from all three job sites without duplicating them", async ({
  page,
}) => {
  await page.goto("/jobs");
  await page.getByRole("button", { name: "Refresh jobs" }).click();

  await expect(page.getByText("Refreshed: 8 open jobs found.")).toBeVisible();
  await expect(page.getByTestId("job-total")).toHaveText("8");
  await page.getByText(/^Companies/).click();
  for (const platform of ["greenhouse", "lever", "ashby"]) {
    await expect(page.getByText(platform, { exact: true })).toBeVisible();
  }

  await page.getByRole("button", { name: "Refresh jobs" }).click();
  await expect(page.getByTestId("job-total")).toHaveText("8");

  // Each press of the button is a line on Activity.
  await page.goto("/activity");
  await expect(
    page
      .getByTestId("activity")
      .getByText(/^Refreshed: 8 open jobs on company boards\./)
      .first(),
  ).toBeVisible();
});

test("the filters from the questionnaire sort the jobs", async ({ page }) => {
  await page.goto("/questions");
  await page.locator('[name="work_countries"]').fill("Kenya, Uganda");
  await page.locator('[name="needs_sponsorship"][value="no"]').check();
  await page.locator('[name="work_mode"]').selectOption("Any");
  await page.locator('[name="target_roles"]').fill("Software Engineer, Backend Engineer");
  await page.locator('[name="min_salary"]').fill("60000");
  await page.locator('[name="salary_currency"]').fill("USD");
  await page.locator('[name="excluded_companies"]').fill("");
  await page.locator('[name="over_18"][value="yes"]').check();
  await page.getByRole("button", { name: "Save answers" }).click();
  await expect(page.getByText("Answers saved.")).toBeVisible();

  await page.goto("/jobs");
  await expect(page.locator('[data-filter="pass"]')).toHaveText("3");
  await expect(page.locator('[data-filter="title"]')).toHaveText("3");
  await expect(page.locator('[data-filter="location"]')).toHaveText("1");
  await expect(page.locator('[data-filter="pay"]')).toHaveText("1");
});

test("scoring ranks the jobs that passed, best first, with a reason for each", async ({ page }) => {
  await page.goto("/resume");
  await page.getByLabel("Resume file").setInputFiles("fixtures/sample-resume.pdf");
  await expect(page).toHaveURL(/\/profile/);

  await page.goto("/jobs");
  await expect(page.getByTestId("unscored")).toHaveText("3");
  await page.getByRole("button", { name: "Score jobs" }).click();
  await expect(page.getByText("Scored 3 jobs.")).toBeVisible();

  const scores = (await page.getByTestId("score").allTextContents()).map(Number);
  expect(scores).toHaveLength(3);
  expect(scores).toEqual([...scores].sort((a, b) => b - a));
  expect(scores[0]).toBeGreaterThanOrEqual(80);

  const first = page.getByTestId("ranked-jobs").locator("li").first();
  await expect(first).toContainText("Engineer");
  await expect(first).toContainText("of your skills");
  await expect(first.getByText("Qualifies")).toBeVisible();
  await expect(page.getByText(/basic rules because no OpenAI key/)).toBeVisible();
});
