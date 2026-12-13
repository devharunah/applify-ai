import { readFileSync } from "node:fs";

import { expect, test } from "@playwright/test";

// One resume slot is shared by every test in this file, so they must not interleave.
test.describe.configure({ mode: "serial" });

for (const name of ["sample-resume.pdf", "sample-resume.docx"]) {
  test(`uploads ${name} and reads the same bytes back`, async ({ page, request }) => {
    await page.goto("/resume");
    await page.getByLabel("Resume file").setInputFiles(`fixtures/${name}`);
    await page.getByRole("button", { name: /resume$/ }).click();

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
  await page.getByRole("button", { name: /resume$/ }).click();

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
  await page.getByRole("button", { name: /resume$/ }).click();

  await expect(page.getByText("Upload a PDF or a Word (.docx) file.")).toBeVisible();
});
