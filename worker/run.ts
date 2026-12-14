import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { BrowserContext, Page } from "playwright";

import type { NextJob } from "@/lib/apply/queue";

import { fillGreenhouseForm, submitGreenhouseForm } from "./adapters/greenhouse";
import type { WorkerApi } from "./api";
import { ParkError } from "./errors";

export type RunOutcome =
  | { kind: "idle"; reason: string }
  | { kind: "done"; outcome: "filled" | "submitted" | "parked" | "failed"; title: string };

type Job = Extract<NextJob, { kind: "job" }>;

const FILLERS: Record<string, (page: Page, job: Job, resumePath: string) => Promise<unknown>> = {
  greenhouse: (page, job, resumePath) => fillGreenhouseForm(page, job.fields, resumePath),
};

const SUBMITTERS: Record<string, (page: Page) => Promise<void>> = {
  greenhouse: submitGreenhouseForm,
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
    await writeFile(resumePath, await api.resume());

    const fill = FILLERS[job.platform];
    if (!fill)
      throw new ParkError("unsupported_form", `${job.platform} forms are not supported yet.`);

    await page.goto(job.formUrl, { waitUntil: "domcontentloaded", timeout: 45_000 });
    await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => undefined);
    await fill(page, job, resumePath);

    // The filled form is photographed before anything is sent.
    const image = await screenshot(page);
    const submit = options.allowSubmit && job.submit ? SUBMITTERS[job.platform] : undefined;
    if (submit) await submit(page);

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
