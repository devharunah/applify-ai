import { expect, test } from "@playwright/test";

const password = "e2e-only-password-1234";

test("the admin invites someone, and a member cannot open the members page", async ({
  page,
  browser,
  baseURL,
}) => {
  // The account from global setup is the first one, so it is the admin.
  await page.goto("/members");
  await expect(page.getByRole("heading", { name: "Members", level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name: "Members" })).toBeVisible();

  const email = `invited.${Date.now()}@example.com`;
  await page.getByLabel("Their email").fill(email);
  await page.getByRole("button", { name: "Invite" }).click();
  await expect(page.getByText("Invited. Send them the sign-up link")).toBeVisible();
  await expect(page.getByTestId("invites")).toContainText(email);
  await expect(page.getByText(/\/signup$/)).toBeVisible();

  // The invited person signs up; the invite is used up, and they are a member.
  const context = await browser.newContext({ baseURL: baseURL ?? "" });
  const other = await context.newPage();
  await other.goto("/signup");
  await other.getByLabel("Name").fill("Sam Example");
  await other.getByLabel("Email").fill(email);
  await other.getByLabel(/Password/).fill(password);
  await other.getByRole("button", { name: "Create account" }).click();
  await expect(other).toHaveURL(/\/resume/);
  await expect(other.getByRole("link", { name: "Members" })).toHaveCount(0);
  const response = await other.goto("/members");
  expect(response?.status()).toBe(404);
  const refused = await other.request.post("/api/members/invite", {
    form: { email: "x@example.com" },
  });
  expect(refused.status()).toBe(403);
  await context.close();

  await page.reload();
  await expect(page.getByTestId("members")).toContainText(email);
  await expect(page.getByText(email)).toHaveCount(1);
});
