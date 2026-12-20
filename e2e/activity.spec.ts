import { expect, test } from "@playwright/test";

test("Run now goes through each step and shows it on the timeline", async ({ page }) => {
  await page.goto("/activity");
  await expect(page.getByRole("heading", { name: "Activity", level: 1 })).toBeVisible();

  await page.getByRole("button", { name: "Run now" }).click();
  await expect(page.getByRole("button", { name: "Running…" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Run now" })).toBeEnabled({ timeout: 60_000 });

  const timeline = page.getByTestId("activity");
  // The practice boards are in use, so discovery is skipped rather than reaching the network.
  await expect(timeline.getByText("Skipped: practice job boards are in use.")).toBeVisible();
  await expect(timeline.getByText("8 open jobs on company boards.")).toBeVisible();
  await expect(timeline.getByText(/passed your filters\.$/).first()).toBeVisible();
  // Without the GitHub token the worker is left to its schedule, and the page says so.
  await expect(
    timeline
      .getByText("Queued forms are filled at the next half hour, when the worker runs.")
      .first(),
  ).toBeVisible();
  await expect(timeline.locator('[data-status="started"]')).toHaveCount(0);
  await expect(page.getByTestId("run-error")).toHaveCount(0);
});

test("the Activity page is behind sign-in", async ({ browser }) => {
  const stranger = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const response = await stranger.request.get("/api/activity");
  expect(response.status()).toBe(401);
  await stranger.close();
});
