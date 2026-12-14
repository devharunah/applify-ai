import { expect, test } from "@playwright/test";

test.describe.configure({ mode: "serial" });

test("refreshing pulls jobs from all three job sites without duplicating them", async ({
  page,
}) => {
  await page.goto("/jobs");
  await page.getByRole("button", { name: "Refresh jobs" }).click();

  await expect(page.getByText("Refreshed: 8 open jobs found.")).toBeVisible();
  await expect(page.getByTestId("job-total")).toHaveText("8");
  for (const platform of ["greenhouse", "lever", "ashby"]) {
    await expect(page.getByText(platform, { exact: true })).toBeVisible();
  }

  await page.getByRole("button", { name: "Refresh jobs" }).click();
  await expect(page.getByTestId("job-total")).toHaveText("8");
});
