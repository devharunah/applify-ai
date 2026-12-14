import type { Page } from "playwright";

import type { FormField, PlannedField } from "@/lib/apply/types";

import { ParkError } from "../errors";
import type { FillResult } from "./greenhouse";

const byName = (name: string) => `[name="${name.replace(/["\\]/g, "\\$&")}"]`;

const CHALLENGE =
  'iframe[src*="hcaptcha"][src*="challenge"]:visible, iframe[title*="hCaptcha challenge" i]:visible, iframe[src*="recaptcha"][src*="bframe"]:visible, iframe[src*="challenges.cloudflare.com"]:visible';

/** Stops before touching the page when it shows a challenge, a login, or no application form. */
export async function checkLeverPage(page: Page): Promise<void> {
  if ((await page.locator('input[type="password"]:visible').count()) > 0) {
    throw new ParkError("login_wall", "The page asked for a password.");
  }
  if ((await page.locator(CHALLENGE).count()) > 0)
    throw new ParkError("captcha", "The page showed a CAPTCHA challenge.");
  if ((await page.locator(`form ${byName("resume")}, form ${byName("name")}`).count()) === 0) {
    throw new ParkError("unexpected_page", "No application form was found on the page.");
  }
}

/**
 * Reads the questions off a Lever application page. Lever publishes no list of them, so the
 * page itself is the only source. Nothing is typed or clicked.
 */
export async function readLeverFields(page: Page): Promise<FormField[]> {
  await checkLeverPage(page);

  // The worker runs through tsx, whose compiler wraps named functions in a `__name` helper
  // that does not exist inside the page. Defining it there keeps the reader below working.
  await page.evaluate("globalThis.__name ??= (fn) => fn");

  return page.evaluate(() => {
    const clean = (text: string | null | undefined) =>
      (text ?? "").replace(/[✱*]/g, "").replace(/\s+/g, " ").trim();
    const fields: {
      id: string;
      label: string;
      type: string;
      required: boolean;
      options?: string[];
    }[] = [];
    const seen = new Set<string>();

    for (const block of Array.from(document.querySelectorAll("form .application-question"))) {
      const labelNode = block.querySelector(".application-label");
      const label = clean(labelNode?.textContent);
      const inputs = Array.from(
        block.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
          "input, textarea, select",
        ),
      ).filter((input) => input.type !== "hidden" && input.name);
      const first = inputs[0];
      if (!label || !first || seen.has(first.name)) continue;
      seen.add(first.name);

      const required =
        Boolean(block.querySelector(".required")) ||
        /✱/.test(labelNode?.textContent ?? "") ||
        inputs.some((input) => input.required);
      const optionLabel = (input: Element) =>
        clean(input.closest("label")?.textContent) || (input as HTMLInputElement).value;

      if (first instanceof HTMLSelectElement) {
        const options = Array.from(first.options)
          .filter((option) => option.value !== "")
          .map((option) => clean(option.textContent));
        fields.push({ id: first.name, label, type: "select", required, options });
      } else if (first.type === "radio") {
        fields.push({
          id: first.name,
          label,
          type: "select",
          required,
          options: inputs.map(optionLabel),
        });
      } else if (first.type === "checkbox" && inputs.length > 1) {
        fields.push({
          id: first.name,
          label,
          type: "multiselect",
          required,
          options: inputs.map(optionLabel),
        });
      } else if (first.type === "checkbox") {
        fields.push({ id: first.name, label, type: "checkbox", required });
      } else if (first.type === "file") {
        fields.push({ id: first.name, label, type: "file", required });
      } else if (first.name === "location") {
        fields.push({ id: first.name, label, type: "autocomplete", required });
      } else {
        fields.push({
          id: first.name,
          label,
          type: first instanceof HTMLTextAreaElement ? "textarea" : "text",
          required,
        });
      }
    }

    return fields;
  }) as Promise<FormField[]>;
}

async function chooseByLabel(page: Page, field: PlannedField, wanted: string): Promise<void> {
  const group = page.locator(byName(field.id));
  const tag = await group.first().evaluate((element) => element.tagName);

  if (tag === "SELECT") {
    try {
      await group.first().selectOption({ label: wanted }, { timeout: 5000 });
    } catch {
      throw new ParkError(
        "no_matching_option",
        `"${wanted}" is not a choice on the page for "${field.label}".`,
      );
    }
    return;
  }

  // Radio buttons and tick boxes: find the one whose visible label is the wanted text.
  const index = (field.options ?? []).indexOf(wanted);
  const count = await group.count();
  if (index < 0 || index >= count) {
    throw new ParkError(
      "no_matching_option",
      `"${wanted}" is not a choice on the page for "${field.label}".`,
    );
  }
  await group.nth(index).check();
}

async function chooseLocation(page: Page, field: PlannedField, text: string): Promise<void> {
  const input = page.locator(byName(field.id));
  const start = (text.split(",")[0] ?? text).trim();
  await input.click();
  await input.pressSequentially(start, { delay: 40 });

  const suggestion = page
    .locator(".dropdown-results:visible")
    .getByText(start, { exact: false })
    .first();
  try {
    await suggestion.click({ timeout: 8000 });
  } catch {
    throw new ParkError(
      "no_matching_option",
      `The page offered no location suggestion for "${start}".`,
    );
  }
}

/** Types the planned answers into a Lever application form. It does not submit. */
export async function fillLeverForm(
  page: Page,
  fields: PlannedField[],
  resumePath: string,
): Promise<FillResult> {
  await checkLeverPage(page);
  const result: FillResult = { filled: [], skipped: [], submitButtonFound: false };

  for (const field of fields) {
    if (field.value === null) {
      result.skipped.push(field.id);
      continue;
    }

    const target = page.locator(byName(field.id));
    if ((await target.count()) === 0) {
      if (field.required)
        throw new ParkError("unexpected_page", `Field "${field.label}" is not on the page.`);
      result.skipped.push(field.id);
      continue;
    }

    if (field.type === "file") {
      await target.setInputFiles(resumePath);
    } else if (field.type === "select" || field.type === "multiselect") {
      for (const option of [field.value].flat()) await chooseByLabel(page, field, option);
    } else if (field.type === "autocomplete") {
      await chooseLocation(page, field, [field.value].flat().join(", "));
    } else if (field.type === "checkbox") {
      await target.check();
    } else {
      await target.fill([field.value].flat().join(", "));
    }
    result.filled.push(field.id);
  }

  await checkLeverPage(page);
  result.submitButtonFound =
    (await page.locator("#btn-submit, form button[type=submit]").count()) > 0;
  return result;
}

/**
 * Presses submit once and waits for Lever to confirm. Only called when real submission is on
 * in both the web app and the worker. Lever pages carry hCaptcha: if it shows a challenge the
 * job is parked, and nothing here tries to get past it.
 */
export async function submitLeverForm(page: Page): Promise<void> {
  await checkLeverPage(page);
  await page.locator("#btn-submit").first().click();

  const confirmed = await Promise.race([
    page.waitForURL(/\/thanks/i, { timeout: 30_000 }).then(() => true),
    page
      .getByText(/application (has been )?submitted|thank you for applying|thanks for applying/i)
      .first()
      .waitFor({ timeout: 30_000 })
      .then(() => true),
  ]).catch(() => false);
  if (confirmed) return;

  if ((await page.locator(CHALLENGE).count()) > 0) {
    throw new ParkError("captcha", "The page showed a CAPTCHA challenge after submit was pressed.");
  }
  const rejected = page.locator(".error-message:visible, [role=alert]:visible, :invalid:visible");
  if ((await rejected.count()) > 0)
    throw new ParkError("form_rejected", "The form showed an error.");
  throw new ParkError("submit_unconfirmed", "No confirmation appeared within 30 seconds.");
}
