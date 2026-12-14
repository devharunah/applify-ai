import { type Browser, expect, test } from "@playwright/test";

/** A second made-up person, in a browser of their own with no cookies from the first. */
async function signUpSomeoneElse(browser: Browser) {
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const page = await context.newPage();
  const email = `sam.lee+${Date.now()}@example.com`;
  const password = "another-e2e-password-5678";

  await page.goto("/signup");
  await page.getByLabel("Name").fill("Sam Lee");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel(/Password/).fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/resume$/);

  return { context, page, email, password };
}

test("each person sees only their own resume and questions", async ({ page, browser }) => {
  // The signed-in test person uploads a resume.
  await page.goto("/resume");
  await page.getByLabel("Resume file").setInputFiles("fixtures/sample-resume.pdf");
  await page.getByRole("button", { name: /resume$/ }).click();
  await expect(page).toHaveURL(/\/profile\?uploaded=1/);

  const sam = await signUpSomeoneElse(browser);

  // Sam starts empty: no resume, no profile, no answers.
  await expect(sam.page.getByText("sample-resume.pdf")).toHaveCount(0);
  expect((await sam.page.request.get("/api/resume")).status()).toBe(404);
  await sam.page.goto("/profile");
  await expect(sam.page.getByLabel("Full name")).toHaveCount(0);

  // Sam uploading his own resume does not replace the first person's.
  await sam.page.goto("/resume");
  await sam.page.getByLabel("Resume file").setInputFiles("fixtures/sample-resume.docx");
  await sam.page.getByRole("button", { name: /resume$/ }).click();
  await expect(sam.page).toHaveURL(/\/profile\?uploaded=1/);

  await page.goto("/resume");
  await expect(page.getByText("sample-resume.pdf")).toBeVisible();
  await expect(page.getByText("sample-resume.docx")).toHaveCount(0);

  await sam.context.close();
});

test("someone can delete their account, and it is gone", async ({ browser }) => {
  const sam = await signUpSomeoneElse(browser);

  await sam.page.goto("/settings");
  await sam.page.locator('[name="confirm"]').fill("DELETE");
  await sam.page.getByLabel("Also delete my account").check();
  await sam.page.getByRole("button", { name: "Delete everything" }).click();
  await expect(sam.page).toHaveURL(/\/login$/);

  await sam.page.getByLabel("Email").fill(sam.email);
  await sam.page.getByLabel("Password").fill(sam.password);
  await sam.page.getByRole("button", { name: "Sign in" }).click();
  await expect(sam.page.getByText("That email and password do not match.")).toBeVisible();

  await sam.context.close();
});
