import type { Locator, Page } from "playwright";

import type { FormField, PlannedField } from "@/lib/apply/types";

import { ParkError } from "../errors";
import type { FillResult } from "./greenhouse";

const ENTRY = ".ashby-application-form-field-entry";
const entryFor = (page: Page, id: string): Locator =>
  page.locator(`${ENTRY}[data-field-path="${id.replace(/["\\]/g, "\\$&")}"]`);

const CHALLENGE =
  'iframe[src*="recaptcha"][src*="bframe"]:visible, iframe[src*="hcaptcha"][src*="challenge"]:visible, iframe[src*="challenges.cloudflare.com"]:visible';

/** Stops before touching the page when it shows a challenge, a login, or no application form. */
export async function checkAshbyPage(page: Page): Promise<void> {
  // The form is drawn by script after the page loads.
  await page
    .locator(ENTRY)
    .first()
    .waitFor({ state: "attached", timeout: 30_000 })
    .catch(() => undefined);

  if ((await page.locator('input[type="password"]:visible').count()) > 0) {
    throw new ParkError("login_wall", "The page asked for a password.");
  }
  if ((await page.locator(CHALLENGE).count()) > 0)
    throw new ParkError("captcha", "The page showed a CAPTCHA challenge.");
  if ((await page.locator(ENTRY).count()) === 0) {
    throw new ParkError("unexpected_page", "No application form was found on the page.");
  }
}

/**
 * Reads the questions off an Ashby application page. Ashby publishes no list of them, so the
 * page itself is the only source. Nothing is typed or clicked.
 */
export async function readAshbyFields(page: Page): Promise<FormField[]> {
  await checkAshbyPage(page);

  // See the note in lever.ts: tsx wraps named functions in a helper the page does not have.
  await page.evaluate("globalThis.__name ??= (fn) => fn");

  return page.evaluate((entrySelector) => {
    const clean = (text: string | null | undefined) => (text ?? "").replace(/\s+/g, " ").trim();
    const fields: {
      id: string;
      label: string;
      type: string;
      required: boolean;
      options?: string[];
    }[] = [];
    const seen = new Set<string>();

    for (const entry of Array.from(document.querySelectorAll<HTMLElement>(entrySelector))) {
      const id = entry.dataset["fieldPath"] ?? "";
      const title = entry.querySelector(".ashby-application-form-question-title, label");
      const label = clean(title?.textContent);
      if (!id || !label || seen.has(id)) continue;
      seen.add(id);

      const required =
        /required/i.test(title?.className ?? "") || Boolean(entry.querySelector("[required]"));
      const optionLabel = (input: Element) =>
        clean(input.closest("label")?.textContent) || clean(input.parentElement?.textContent);

      const yesNo = Array.from(
        entry.querySelectorAll(".ashby-application-form-input-yesno button, button[data-option]"),
      );
      const typed = entry.querySelector<HTMLInputElement>(
        'input[type="text"], input[type="email"], input[type="tel"], input[type="url"], input[type="number"], input:not([type])',
      );
      const radios = Array.from(entry.querySelectorAll<HTMLInputElement>('input[type="radio"]'));
      const boxes = Array.from(entry.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'));

      if (yesNo.length > 0) {
        fields.push({
          id,
          label,
          type: "select",
          required,
          options: yesNo.map((button) => clean(button.textContent)),
        });
      } else if (entry.querySelector('input[type="file"]')) {
        fields.push({ id, label, type: "file", required });
      } else if (entry.querySelector('input[role="combobox"]')) {
        fields.push({ id, label, type: "autocomplete", required });
      } else if (entry.querySelector("textarea")) {
        fields.push({ id, label, type: "textarea", required });
      } else if (typed) {
        fields.push({ id, label, type: "text", required });
      } else if (radios.length > 0) {
        fields.push({ id, label, type: "select", required, options: radios.map(optionLabel) });
      } else if (boxes.length > 1) {
        fields.push({ id, label, type: "multiselect", required, options: boxes.map(optionLabel) });
      } else if (boxes.length === 1) {
        fields.push({ id, label, type: "checkbox", required });
      }
    }

    return fields;
  }, ENTRY) as Promise<FormField[]>;
}

async function choose(entry: Locator, field: PlannedField, wanted: string): Promise<void> {
  const button = entry
    .locator("button")
    .filter({ hasText: new RegExp(`^\\s*${wanted.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`) });
  if ((await button.count()) > 0) {
    await button.first().click();
    return;
  }

  const index = (field.options ?? []).indexOf(wanted);
  const inputs = entry.locator('input[type="radio"], input[type="checkbox"]');
  if (index < 0 || index >= (await inputs.count())) {
    throw new ParkError(
      "no_matching_option",
      `"${wanted}" is not a choice on the page for "${field.label}".`,
    );
  }
  await inputs.nth(index).check({ force: true });
}

async function chooseSuggestion(page: Page, entry: Locator, text: string): Promise<void> {
  const input = entry.locator('input[role="combobox"]');
  const start = (text.split(",")[0] ?? text).trim();
  await input.click();
  await input.pressSequentially(start, { delay: 40 });

  const escaped = start.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  try {
    await page
      .getByRole("option", { name: new RegExp(`^${escaped}`, "i") })
      .first()
      .click({ timeout: 8000 });
  } catch {
    await page.keyboard.press("Escape");
    throw new ParkError(
      "no_matching_option",
      `The page offered no location suggestion for "${start}".`,
    );
  }
}

/** Types the planned answers into an Ashby application form. It does not submit. */
export async function fillAshbyForm(
  page: Page,
  fields: PlannedField[],
  resumePath: string,
): Promise<FillResult> {
  await checkAshbyPage(page);
  const result: FillResult = { filled: [], skipped: [], submitButtonFound: false };

  for (const field of fields) {
    if (field.value === null) {
      result.skipped.push(field.id);
      continue;
    }

    const entry = entryFor(page, field.id);
    if ((await entry.count()) === 0) {
      if (field.required)
        throw new ParkError("unexpected_page", `Field "${field.label}" is not on the page.`);
      result.skipped.push(field.id);
      continue;
    }

    if (field.type === "file") {
      await entry.locator('input[type="file"]').setInputFiles(resumePath);
    } else if (field.type === "select" || field.type === "multiselect") {
      for (const option of [field.value].flat()) await choose(entry, field, option);
    } else if (field.type === "autocomplete") {
      await chooseSuggestion(page, entry, [field.value].flat().join(", "));
    } else if (field.type === "checkbox") {
      await entry.locator('input[type="checkbox"]').check({ force: true });
    } else {
      await entry
        .locator('textarea, input:not([type="radio"]):not([type="checkbox"]):not([type="file"])')
        .first()
        .fill([field.value].flat().join(", "));
    }
    result.filled.push(field.id);
  }

  await checkAshbyPage(page);
  result.submitButtonFound =
    (await page.getByRole("button", { name: /submit application/i }).count()) > 0;
  return result;
}

/**
 * Presses submit once and waits for Ashby to confirm. Only called when real submission is on
 * in both the web app and the worker. A challenge parks the job; nothing tries to get past it.
 */
export async function submitAshbyForm(page: Page): Promise<void> {
  await checkAshbyPage(page);
  await page
    .getByRole("button", { name: /submit application/i })
    .first()
    .click();

  const confirmed = await page
    .getByText(
      /application (was|has been) (successfully )?(submitted|received)|thank you for applying|thanks for applying|successfully submitted/i,
    )
    .first()
    .waitFor({ timeout: 30_000 })
    .then(() => true)
    .catch(() => false);
  if (confirmed) return;

  if ((await page.locator(CHALLENGE).count()) > 0) {
    throw new ParkError("captcha", "The page showed a CAPTCHA challenge after submit was pressed.");
  }
  const rejected = page.locator('[role="alert"]:visible, [class*="error" i]:visible');
  if ((await rejected.count()) > 0) {
    const message = ((await rejected.first().textContent()) ?? "").trim().slice(0, 200);
    throw new ParkError("form_rejected", message || "The form showed an error.");
  }
  throw new ParkError("submit_unconfirmed", "No confirmation appeared within 30 seconds.");
}
