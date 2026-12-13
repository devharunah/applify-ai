import { expect, test } from "@playwright/test";

test.describe.configure({ mode: "serial" });

test("flags the needed answers when they are left empty", async ({ page }) => {
  await page.goto("/questions");
  await page.locator('[name="work_countries"]').fill("");
  await page.locator('[name="target_roles"]').fill("");
  await page.getByRole("button", { name: "Save answers" }).click();

  await expect(page.getByText(/still need attention/)).toBeVisible();
  await expect(page.locator('[data-missing="work_countries"]')).toBeVisible();
  await expect(page.locator('[data-missing="target_roles"]')).toBeVisible();
});

test("saves every kind of answer and shows them again after reload", async ({ page }) => {
  await page.goto("/questions");
  await page.locator('[name="work_countries"]').fill("Kenya, Uganda");
  await page.locator('[name="needs_sponsorship"][value="no"]').check();
  await page.locator('[name="work_mode"]').selectOption("Remote only");
  await page.locator('[name="target_roles"]').fill("Software Engineer, Backend Engineer");
  await page.locator('[name="min_salary"]').fill("60000");
  await page.locator('[name="notice_period"]').fill("One month");
  await page.locator('[name="excluded_companies"]').fill("Brightpath Labs\nExample Corp");
  await page.locator('[name="over_18"][value="yes"]').check();
  await page.locator('[name="daily_limit"]').fill("10");
  await page.locator('[name="min_match_score"]').fill("80");
  await page.getByRole("button", { name: "Save answers" }).click();

  await expect(page.getByText("Answers saved.")).toBeVisible();

  await page.goto("/questions");
  await expect(page.locator('[name="work_countries"]')).toHaveValue("Kenya, Uganda");
  await expect(page.locator('[name="needs_sponsorship"][value="no"]')).toBeChecked();
  await expect(page.locator('[name="work_mode"]')).toHaveValue("Remote only");
  await expect(page.locator('[name="min_salary"]')).toHaveValue("60000");
  await expect(page.locator('[name="excluded_companies"]')).toHaveValue(
    "Brightpath Labs\nExample Corp",
  );
  await expect(page.locator('[name="daily_limit"]')).toHaveValue("10");
  await expect(page.locator('[name="gender"]')).toHaveValue("Prefer not to say");
  await expect(page.getByText(/Applying starts once/)).toHaveCount(0);
});
