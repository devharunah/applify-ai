import { readFileSync } from "node:fs";

import { expect, test } from "@playwright/test";

// One resume slot is shared by every test in this file, so they must not interleave.
test.describe.configure({ mode: "serial" });

for (const name of ["sample-resume.pdf", "sample-resume.docx"]) {
  test(`uploads ${name} and reads the same bytes back`, async ({ page, request }) => {
    await page.goto("/resume");
    await page.getByLabel("Resume file").setInputFiles(`fixtures/${name}`);

    // The words came out of the file: the profile opens with the made-up person's name.
    await expect(page).toHaveURL(/\/profile\?uploaded=1/);
    await expect(page.getByLabel("Full name")).toHaveValue("Jordan Avery");

    await page.goto("/resume");
    await expect(page.getByText(name)).toBeVisible();

    const stored = await request.get("/api/resume");
    expect(stored.status()).toBe(200);
    expect(Buffer.compare(await stored.body(), readFileSync(`fixtures/${name}`))).toBe(0);
  });
}

test("refuses a PDF with no readable text and keeps the previous resume", async ({ page }) => {
  await page.goto("/resume");
  await page.getByLabel("Resume file").setInputFiles({
    name: "broken.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4 this is not a real pdf body"),
  });

  await expect(page.getByText(/could not be read|No text found/)).toBeVisible();
  await expect(page.getByText("sample-resume.docx")).toBeVisible();
});

test("refuses a file that is not a resume", async ({ page }) => {
  await page.goto("/resume");
  await page.getByLabel("Resume file").setInputFiles({
    name: "resume.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("<html>not really a pdf</html>"),
  });

  await expect(page.getByText("Upload a PDF or a Word (.docx) file.")).toBeVisible();
});

test("one click picks the file, and progress shows while it is read", async ({ page }) => {
  await page.goto("/resume");
  await expect(page.getByRole("button", { name: /Upload (your|a new) resume/ })).toBeVisible();

  // Hold the upload a moment so the progress panel can be seen.
  await page.route("**/api/resume", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 4500));
    await route.continue();
  });

  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: /Upload (your|a new) resume/ }).click();
  await (await chooser).setFiles("fixtures/sample-resume.pdf");

  const progress = page.getByRole("status").filter({ hasText: "sample-resume.pdf" });
  await expect(progress).toBeVisible();
  await expect(progress).toContainText("Uploading your file");
  await expect(progress).toContainText("Reading through your resume");

  await expect(page).toHaveURL(/\/profile\?uploaded=1/);
  await expect(page.getByLabel("Full name")).toHaveValue("Jordan Avery");
});
