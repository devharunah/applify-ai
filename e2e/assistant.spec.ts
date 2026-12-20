import { expect, test } from "@playwright/test";

test("the assistant shows each step it takes, then answers, and keeps the chat", async ({
  page,
}) => {
  await page.goto("/assistant");
  await expect(page.getByRole("heading", { name: "Assistant", level: 1 })).toBeVisible();

  // The browser tests run without an AI key, so the assistant follows a few plain phrases.
  await page.getByRole("button", { name: "Find me remote jobs that fit my resume" }).click();
  const reply = page.getByTestId("assistant-reply").last();
  await expect(reply.getByText("Finding and scoring jobs")).toBeVisible();
  await expect(reply.getByText(/No AI key is set/)).toBeVisible({ timeout: 90_000 });
  await expect(reply.getByTestId("steps").locator('[data-status="done"]')).toHaveCount(2);
  await expect(reply.getByText("Listing your best matches")).toBeVisible();

  await page.getByLabel("Message").fill("status");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(
    page.getByTestId("assistant-reply").last().getByText("Checking where things stand"),
  ).toBeVisible();
  await expect(page.getByTestId("assistant-reply")).toHaveCount(2);

  // The chat is still there after a reload, and can be cleared.
  await page.reload();
  await expect(page.getByTestId("assistant-reply")).toHaveCount(2);
  await page.getByRole("button", { name: "Clear chat" }).click();
  await expect(page.getByTestId("assistant-reply")).toHaveCount(0);
});

test("the assistant is behind sign-in", async ({ browser }) => {
  const stranger = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const response = await stranger.request.post("/api/assistant", { data: { message: "hi" } });
  expect(response.status()).toBe(401);
  await stranger.close();
});
