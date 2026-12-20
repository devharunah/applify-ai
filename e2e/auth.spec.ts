import { expect, test } from "@playwright/test";

import { TEST_USER } from "./global-setup";

test.describe("signed out", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("pages send you to sign in, and the API refuses", async ({ page, request }) => {
    await page.goto("/jobs");
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();

    expect((await request.get("/api/resume")).status()).toBe(401);
    expect((await request.post("/api/jobs/refresh")).status()).toBe(401);
  });

  test("a forged session cookie does not get in", async ({ page, context, baseURL }) => {
    await context.addCookies([
      { name: "better-auth.session_token", value: "forged.value", url: baseURL ?? "" },
    ]);
    await page.goto("/jobs");
    await expect(page).toHaveURL(/\/login$/);
    expect((await page.request.get("/api/resume")).status()).toBe(401);
  });

  test("a wrong password is refused", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill(TEST_USER.email);
    await page.getByLabel("Password").fill("definitely-wrong-password");
    await page.getByRole("button", { name: "Sign in" }).click();

    await expect(page.getByText("That email and password do not match.")).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);
  });

  test("a new person can sign up, sign out and sign back in", async ({ page }) => {
    const email = `sam.lee+${Date.now()}@example.com`;
    const password = "another-e2e-password-5678";

    await page.goto("/signup");
    await page.getByLabel("Name").fill("Sam Lee");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel(/Password/).fill(password);
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page).toHaveURL(/\/resume$/);
    await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();

    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/login$/);
    await page.goto("/jobs");
    await expect(page).toHaveURL(/\/login$/);

    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/assistant$/);
    await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  });

  test("a short password is refused at sign-up", async ({ request, baseURL }) => {
    const response = await request.post("/api/auth/sign-up/email", {
      headers: { origin: baseURL ?? "" },
      data: { name: "Short", email: `short+${Date.now()}@example.com`, password: "short" },
    });
    expect(response.status()).toBe(400);
  });

  test("password reset says plainly when email is not set up", async ({ page }) => {
    await page.goto("/forgot-password");
    await expect(page.getByRole("status")).toContainText("Email is not set up on this server");
  });
});

test("the signed-in test user reaches the app", async ({ page }) => {
  await page.goto("/jobs");
  await expect(page).toHaveURL(/\/jobs$/);
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
});
