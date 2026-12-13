import { readFileSync } from "node:fs";

import { expect, test } from "@playwright/test";

// One resume slot is shared by every test in this file, so they must not interleave.
test.describe.configure({ mode: "serial" });

for (const name of ["sample-resume.pdf", "sample-resume.docx"]) {
  test(`uploads ${name} and reads the same bytes back`, async ({ page, request }) => {
    await page.goto("/resume");
    await page.getByLabel("Resume file").setInputFiles(`fixtures/${name}`);
    await page.getByRole("button", { name: /resume$/ }).click();

    await expect(page.getByText("Resume uploaded.")).toBeVisible();
    await expect(page.getByText(name)).toBeVisible();

    const stored = await request.get("/api/resume");
    expect(stored.status()).toBe(200);
    expect(Buffer.compare(await stored.body(), readFileSync(`fixtures/${name}`))).toBe(0);
  });
}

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
