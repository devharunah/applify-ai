import { expect, test } from "@playwright/test";

test.describe.configure({ mode: "serial" });

test("shows what was read from the resume and keeps edits after reload", async ({ page }) => {
  await page.goto("/resume");
  await page.getByLabel("Resume file").setInputFiles("fixtures/sample-resume.pdf");
  await page.getByRole("button", { name: /resume$/ }).click();

  await expect(page).toHaveURL(/\/profile\?uploaded=1/);
  await expect(page.getByLabel("Full name")).toHaveValue("Jordan Avery");
  await expect(page.locator('select[name="seniority"]')).toHaveValue("senior");
  await expect(page.getByLabel("Role 1 title")).toHaveValue("Senior Software Engineer");
  await expect(page.getByText("Not confirmed yet")).toBeVisible();

  await page.getByLabel("Headline", { exact: true }).fill("Staff Engineer");
  await page.getByLabel("Skills", { exact: true }).fill("TypeScript, PostgreSQL, Go");
  await page.getByLabel("Role 3 title").fill("Intern");
  await page.getByLabel("Employer").nth(2).fill("Example Startup");
  await page.getByRole("button", { name: "Save and confirm profile" }).click();

  await expect(page.getByText("Profile saved.")).toBeVisible();

  await page.goto("/profile");
  await expect(page.getByLabel("Headline", { exact: true })).toHaveValue("Staff Engineer");
  await expect(page.getByLabel("Skills", { exact: true })).toHaveValue(
    "TypeScript, PostgreSQL, Go",
  );
  await expect(page.getByLabel("Role 3 title")).toHaveValue("Intern");
  await expect(page.getByLabel("Role 4 title")).toHaveValue("");
  await expect(page.getByText("Not confirmed yet")).toHaveCount(0);
});
