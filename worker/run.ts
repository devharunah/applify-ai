import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { BrowserContext, Page } from "playwright";

import type { FormField, PlannedField } from "@/lib/apply/types";

import { fillAshbyForm, readAshbyFields, submitAshbyForm } from "./adapters/ashby";
import { fillGreenhouseForm, submitGreenhouseForm } from "./adapters/greenhouse";
import { fillLeverForm, readLeverFields, submitLeverForm } from "./adapters/lever";
import type { WorkerApi } from "./api";
import { ParkError } from "./errors";

export type RunOutcome =
  | { kind: "idle"; reason: string }
  | { kind: "done"; outcome: "filled" | "submitted" | "parked" | "failed"; title: string };

interface Adapter {
  /** Present for sites that publish no question list: reads the questions off the open page. */
  read?: (page: Page) => Promise<FormField[]>;
  fill: (page: Page, fields: PlannedField[], resumePath: string) => Promise<unknown>;
  submit: (page: Page) => Promise<void>;
}

const ADAPTERS: Record<string, Adapter> = {
  greenhouse: { fill: fillGreenhouseForm, submit: submitGreenhouseForm },
  lever: { read: readLeverFields, fill: fillLeverForm, submit: submitLeverForm },
  ashby: { read: readAshbyFields, fill: fillAshbyForm, submit: submitAshbyForm },
};

export interface RunOptions {
  /**
   * The worker's own switch for real submission (ALLOW_REAL_SUBMIT=true in its environment).
   * Submit is pressed only when this AND the web app's switch are both on.
   */
  allowSubmit: boolean;
}

const safeName = (name: string) => name.replace(/[^\w.-]+/g, "_").slice(-80) || "resume.pdf";

async function screenshot(page: Page): Promise<Uint8Array | undefined> {
  try {
    return new Uint8Array(await page.screenshot({ fullPage: true, type: "png" }));
  } catch {
    return undefined;
  }
}

/**
 * Takes one job from the queue and fills its form. Every path ends in a report to the web app,
 * so no application is left in limbo. Nothing here submits a form.
 */
export async function processOne(
  api: WorkerApi,
  context: BrowserContext,
  options: RunOptions = { allowSubmit: false },
): Promise<RunOutcome> {
  const job = await api.next();
  if (job.kind === "idle") return job;

  const folder = await mkdtemp(join(tmpdir(), "apply-"));
  const page = await context.newPage();

  try {
    const resumePath = join(folder, safeName(job.resumeFilename));
    await writeFile(resumePath, await api.resume(job.applicationId));

    const adapter = ADAPTERS[job.platform];
    if (!adapter)
      throw new ParkError("unsupported_form", `${job.platform} forms are not supported yet.`);

    await page.goto(job.formUrl, { waitUntil: "domcontentloaded", timeout: 45_000 });
    await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => undefined);

    let fields = job.fields;
    if (fields === null) {
      if (!adapter.read)
        throw new ParkError("unsupported_form", "No way to read this form's questions.");
      const plan = await api.plan(job.applicationId, await adapter.read(page));
      // The web app has already recorded the parking, with the question that caused it.
      if (plan.kind === "parked") return { kind: "done", outcome: "parked", title: job.title };
      fields = plan.fields;
    }
    await adapter.fill(page, fields, resumePath);

    // The filled form is photographed before anything is sent.
    const image = await screenshot(page);
    const submit = options.allowSubmit && job.submit;
    if (submit) await adapter.submit(page);

    const outcome = submit ? "submitted" : "filled";
    await api.report({
      applicationId: job.applicationId,
      outcome,
      ...(image ? { screenshot: image } : {}),
    });
    return { kind: "done", outcome, title: job.title };
  } catch (error) {
    const image = await screenshot(page);
    const parked = error instanceof ParkError;
    await api.report({
      applicationId: job.applicationId,
      outcome: parked ? "parked" : "failed",
      ...(parked
        ? { parkReason: error.reason, detail: error.detail }
        : { detail: error instanceof Error ? error.message.slice(0, 500) : "Unknown error" }),
      ...(image ? { screenshot: image } : {}),
    });
    return { kind: "done", outcome: parked ? "parked" : "failed", title: job.title };
  } finally {
    await page.close().catch(() => undefined);
    await rm(folder, { recursive: true, force: true });
  }
}

/** A pause between applications, with some randomness, so the worker never hammers a site. */
export function spacingMs(seconds: number, random = Math.random()): number {
  return Math.round(seconds * 1000 * (0.75 + random * 0.5));
}
