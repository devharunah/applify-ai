import type { Page } from "playwright";

import type { PlannedField } from "@/lib/apply/types";

import { ParkError } from "../errors";

export interface FillResult {
  /** Field ids that were filled in. */
  filled: string[];
  /** Field ids deliberately left empty. */
  skipped: string[];
  /** The submit button was found. This adapter never presses it. */
  submitButtonFound: boolean;
}

const css = (id: string) => `[id="${id.replace(/"/g, '\\"')}"]`;

/**
 * Looks for reasons to stop before touching anything. A visible CAPTCHA challenge or a login
 * form parks the job. Nothing here tries to get past either.
 */
export async function checkGreenhousePage(page: Page): Promise<void> {
  if ((await page.locator('input[type="password"]:visible').count()) > 0) {
    throw new ParkError("login_wall", "The page asked for a password.");
  }

  const challenge = page.locator(
    'iframe[src*="recaptcha"][src*="bframe"]:visible, iframe[src*="hcaptcha"][src*="challenge"]:visible, iframe[src*="challenges.cloudflare.com"]:visible, [class*="captcha-challenge"]:visible',
  );
  if ((await challenge.count()) > 0)
    throw new ParkError("captcha", "The page showed a CAPTCHA challenge.");

  if ((await page.locator(`form ${css("first_name")}`).count()) === 0) {
    throw new ParkError("unexpected_page", "No application form was found on the page.");
  }
}

async function chooseOption(page: Page, id: string, option: string): Promise<void> {
  const input = page.locator(css(id));
  await input.click();
  // Typing narrows long lists (countries have about 250 entries).
  await input.fill(option);

  const choice = page.getByRole("option", { name: option, exact: true }).first();
  try {
    await choice.click({ timeout: 5000 });
  } catch {
    await page.keyboard.press("Escape");
    throw new ParkError(
      "no_matching_option",
      `"${option}" is not a choice on the page for field ${id}.`,
    );
  }
}

/** Types into a type-ahead box and picks the first suggestion that starts the same way. */
async function chooseSuggestion(page: Page, id: string, text: string): Promise<void> {
  const input = page.locator(css(id));
  const start = (text.split(",")[0] ?? text).trim();
  await input.click();
  await input.pressSequentially(start, { delay: 40 });

  const escaped = start.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const suggestion = page.getByRole("option", { name: new RegExp(`^${escaped}`, "i") }).first();
  try {
    await suggestion.click({ timeout: 8000 });
  } catch {
    await page.keyboard.press("Escape");
    throw new ParkError(
      "no_matching_option",
      `The page offered no suggestion for "${start}" in field ${id}.`,
    );
  }
}

/**
 * Types the planned answers into a Greenhouse application form. It does not submit: there is
 * no code in this file that presses the submit button.
 */
export async function fillGreenhouseForm(
  page: Page,
  fields: PlannedField[],
  resumePath: string,
): Promise<FillResult> {
  await checkGreenhousePage(page);

  const result: FillResult = { filled: [], skipped: [], submitButtonFound: false };

  for (const field of fields) {
    if (field.value === null) {
      result.skipped.push(field.id);
      continue;
    }

    const target = page.locator(css(field.id));
    if ((await target.count()) === 0) {
      if (field.required)
        throw new ParkError(
          "unexpected_page",
          `Field ${field.id} ("${field.label}") is not on the page.`,
        );
      result.skipped.push(field.id);
      continue;
    }

    if (field.type === "file") {
      await target.setInputFiles(resumePath);
    } else if (field.type === "select" || field.type === "multiselect") {
      for (const option of [field.value].flat()) await chooseOption(page, field.id, option);
    } else if (field.type === "autocomplete") {
      await chooseSuggestion(page, field.id, [field.value].flat().join(", "));
    } else if (field.type === "checkbox") {
      await target.check();
    } else {
      await target.fill([field.value].flat().join(", "));
    }

    result.filled.push(field.id);
  }

  // Filling can itself trigger a challenge. Look again before reporting success.
  await checkGreenhousePage(page);
  result.submitButtonFound = (await page.locator('form button[type="submit"]').count()) > 0;

  return result;
}
