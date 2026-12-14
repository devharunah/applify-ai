import { and, count, desc, eq, gte, inArray, lt, notInArray, sql } from "drizzle-orm";

import type { AiClient } from "@/lib/ai";
import type { Db } from "@/lib/db";
import {
  DEFAULT_USER_ID,
  applicationAnswers,
  applications,
  companies,
  jobs,
} from "@/lib/db/schema";
import type { FeedFetcher, Platform } from "@/lib/jobs/types";
import { getProfile } from "@/lib/profile/repo";
import { getAnswers } from "@/lib/questions/repo";
import { isQuestionnaireComplete } from "@/lib/questions/validate";
import { isPaused, realSubmitEnabled } from "@/lib/settings";
import type { FileStore } from "@/lib/storage/types";

import { greenhouseFormUrl, greenhouseQuestionsUrl, parseGreenhouseQuestions } from "./greenhouse";
import { planApplication } from "./plan";
import type { FillPlan, FormField, ParkReason, PlannedField } from "./types";

/** Job sites whose forms the worker can fill today. Others are found and scored but not queued. */
export const SUPPORTED_PLATFORMS: Platform[] = ["greenhouse", "lever", "ashby"];

/** A site that publishes its form questions, so the form can be planned before a browser opens. */
interface FormSource {
  questionsUrl: (boardToken: string, jobId: string) => string;
  formUrl: (boardToken: string, jobId: string) => string;
  parse: (json: unknown) => FormField[];
}

const FORM_SOURCES: Partial<Record<Platform, FormSource>> = {
  greenhouse: {
    questionsUrl: greenhouseQuestionsUrl,
    formUrl: greenhouseFormUrl,
    parse: parseGreenhouseQuestions,
  },
};

/**
 * Sites that publish no question list. The worker reads the questions off the page and sends
 * them back to be planned. The form address comes from the job feed, so its host is checked.
 */
const PAGE_READ_HOSTS: Partial<Record<Platform, string[]>> = {
  lever: ["jobs.lever.co", "jobs.eu.lever.co"],
  ashby: ["jobs.ashbyhq.com"],
};

function trustedFormUrl(platform: Platform, applyUrl: string): string | null {
  try {
    const url = new URL(applyUrl);
    return url.protocol === "https:" && (PAGE_READ_HOSTS[platform] ?? []).includes(url.hostname)
      ? url.toString()
      : null;
  } catch {
    return null;
  }
}

export type QueueBlock = "no_profile" | "questionnaire_incomplete";

/** Puts every job that qualifies, and has no application yet, in the queue. */
export async function enqueueQualifying(db: Db): Promise<{ queued: number; blocked?: QueueBlock }> {
  if (!(await getProfile(db))) return { queued: 0, blocked: "no_profile" };

  const answers = await getAnswers(db);
  if (!isQuestionnaireComplete(answers)) return { queued: 0, blocked: "questionnaire_incomplete" };

  const threshold = Number(answers["min_match_score"] ?? 75);
  const already = db.select({ id: applications.jobId }).from(applications);
  const qualifying = await db
    .select({ id: jobs.id })
    .from(jobs)
    .where(
      and(
        eq(jobs.filterResult, "pass"),
        gte(jobs.score, threshold),
        inArray(jobs.platform, SUPPORTED_PLATFORMS),
        notInArray(jobs.id, already),
      ),
    );

  if (qualifying.length === 0) return { queued: 0 };

  const inserted = await db
    .insert(applications)
    .values(qualifying.map((job) => ({ jobId: job.id })))
    .onConflictDoNothing()
    .returning({ id: applications.id });

  return { queued: inserted.length };
}

const startOfDay = (now: Date) =>
  new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

/** A worker that died mid-form leaves a row "filling". After this long it goes back in the queue. */
const STALE_FILLING_MS = 15 * 60 * 1000;

export async function sentToday(db: Db, now: Date): Promise<number> {
  const [row] = await db
    .select({ value: count() })
    .from(applications)
    .where(
      and(
        inArray(applications.status, ["dry_run", "submitted", "filling"]),
        gte(applications.updatedAt, startOfDay(now)),
      ),
    );
  return row?.value ?? 0;
}

async function claimNext(db: Db, now: Date) {
  await db
    .update(applications)
    .set({ status: "queued", updatedAt: now })
    .where(
      and(
        eq(applications.status, "filling"),
        lt(applications.updatedAt, new Date(now.getTime() - STALE_FILLING_MS)),
      ),
    );

  const [next] = await db
    .select({
      id: applications.id,
      jobId: jobs.id,
      platform: jobs.platform,
      externalId: jobs.externalId,
      title: jobs.title,
      location: jobs.location,
      description: jobs.description,
      applyUrl: jobs.applyUrl,
      companyName: companies.name,
      boardToken: companies.boardToken,
    })
    .from(applications)
    .innerJoin(jobs, eq(jobs.id, applications.jobId))
    .innerJoin(companies, eq(companies.id, jobs.companyId))
    .where(eq(applications.status, "queued"))
    .orderBy(desc(jobs.score), applications.createdAt)
    .limit(1);

  if (!next) return null;

  // Only take it if it is still queued, so two workers can never fill the same form.
  const claimed = await db
    .update(applications)
    .set({ status: "filling", updatedAt: now })
    .where(and(eq(applications.id, next.id), eq(applications.status, "queued")))
    .returning({ id: applications.id });

  return claimed.length > 0 ? next : null;
}

const answerText = (value: PlannedField["value"]) =>
  value === null ? null : [value].flat().join(", ");

/** Keeps the full record of what was (or would be) entered for one application. */
async function saveAnswerLog(db: Db, applicationId: string, plan: FillPlan): Promise<void> {
  await db.delete(applicationAnswers).where(eq(applicationAnswers.applicationId, applicationId));
  if (plan.fields.length === 0) return;

  await db.insert(applicationAnswers).values(
    plan.fields.map((field) => ({
      applicationId,
      question: field.label,
      fieldType: field.type,
      required: field.required,
      options: field.options ?? null,
      classification: field.classification,
      answer: field.type === "file" && field.value ? "(your resume file)" : answerText(field.value),
      source: field.source,
    })),
  );
}

async function finish(
  db: Db,
  applicationId: string,
  status: "dry_run" | "parked" | "failed",
  now: Date,
  reason?: string,
  question?: string,
) {
  await db
    .update(applications)
    .set({ status, parkReason: reason ?? null, parkQuestion: question ?? null, updatedAt: now })
    .where(eq(applications.id, applicationId));
}

export type NextJob =
  | { kind: "idle"; reason: "empty" | "daily_limit" | "no_profile" | "paused" }
  | {
      kind: "job";
      applicationId: string;
      platform: Platform;
      formUrl: string;
      title: string;
      companyName: string;
      /** `null` when the worker must read the questions off the page and ask for a plan. */
      fields: PlannedField[] | null;
      resumeFilename: string;
      /** True only when the server was started with ALLOW_REAL_SUBMIT=true. */
      submit: boolean;
    };

/**
 * Hands the worker its next form, fully planned. Jobs that turn out to need the user (a risky
 * question, a missing consent) are parked here, before any browser opens, and the next one is tried.
 */
export async function prepareNext(
  db: Db,
  ai: AiClient | null,
  fetcher: FeedFetcher,
  now = new Date(),
): Promise<NextJob> {
  const stored = await getProfile(db);
  if (!stored?.resumeKey) return { kind: "idle", reason: "no_profile" };

  if (await isPaused(db)) return { kind: "idle", reason: "paused" };

  const answers = await getAnswers(db);
  const limit = Number(answers["daily_limit"] ?? 15);

  for (;;) {
    if ((await sentToday(db, now)) >= limit) return { kind: "idle", reason: "daily_limit" };

    const next = await claimNext(db, now);
    if (!next) return { kind: "idle", reason: "empty" };

    const pageUrl = trustedFormUrl(next.platform, next.applyUrl);
    if (pageUrl) {
      return {
        kind: "job",
        applicationId: next.id,
        platform: next.platform,
        formUrl: pageUrl,
        title: next.title,
        companyName: next.companyName,
        fields: null,
        resumeFilename: stored.resumeFilename ?? "resume.pdf",
        submit: realSubmitEnabled(),
      };
    }

    const source = FORM_SOURCES[next.platform];
    if (!source) {
      await finish(
        db,
        next.id,
        "parked",
        now,
        "unsupported_form" satisfies ParkReason,
        `${next.platform} forms are not supported yet.`,
      );
      continue;
    }

    let plan: FillPlan;
    try {
      const fields = source.parse(
        await fetcher(source.questionsUrl(next.boardToken, next.externalId)),
      );
      plan = await planApplication(
        fields,
        { profile: stored.data, answers, job: { ...next, id: next.jobId } },
        ai,
      );
    } catch (error) {
      console.error("Could not plan application", error instanceof Error ? error.message : error);
      await finish(
        db,
        next.id,
        "failed",
        now,
        "The job's form could not be read. It may have closed.",
      );
      continue;
    }

    await saveAnswerLog(db, next.id, plan);

    if (plan.status === "parked") {
      await finish(db, next.id, "parked", now, plan.parkReason, plan.parkQuestion);
      continue;
    }

    return {
      kind: "job",
      applicationId: next.id,
      platform: next.platform,
      formUrl: source.formUrl(next.boardToken, next.externalId),
      title: next.title,
      companyName: next.companyName,
      fields: plan.fields,
      resumeFilename: stored.resumeFilename ?? "resume.pdf",
      submit: realSubmitEnabled(),
    };
  }
}

export type PagePlan =
  | { kind: "plan"; fields: PlannedField[] }
  | { kind: "parked" }
  | { kind: "refused" };

/**
 * Plans a form whose questions the worker read off the page. A form that needs the user is
 * parked here and the worker moves on.
 */
export async function planFromPage(
  db: Db,
  ai: AiClient | null,
  applicationId: string,
  fields: FormField[],
  now = new Date(),
): Promise<PagePlan> {
  const [held] = await db
    .select({
      id: applications.id,
      jobId: jobs.id,
      title: jobs.title,
      location: jobs.location,
      description: jobs.description,
      companyName: companies.name,
    })
    .from(applications)
    .innerJoin(jobs, eq(jobs.id, applications.jobId))
    .innerJoin(companies, eq(companies.id, jobs.companyId))
    .where(and(eq(applications.id, applicationId), eq(applications.status, "filling")));
  const stored = await getProfile(db);
  if (!held || !stored) return { kind: "refused" };

  const plan = await planApplication(
    fields,
    { profile: stored.data, answers: await getAnswers(db), job: { ...held, id: held.jobId } },
    ai,
  );
  await saveAnswerLog(db, held.id, plan);

  if (plan.status === "parked") {
    await finish(db, held.id, "parked", now, plan.parkReason, plan.parkQuestion);
    return { kind: "parked" };
  }
  return { kind: "plan", fields: plan.fields };
}

export interface WorkerResult {
  applicationId: string;
  outcome: "filled" | "submitted" | "parked" | "failed";
  parkReason?: string;
  detail?: string;
  screenshot?: Uint8Array;
}

/** Records what the worker did. Only an application the worker actually holds can be reported on. */
export async function recordResult(
  db: Db,
  store: FileStore,
  result: WorkerResult,
  now = new Date(),
): Promise<boolean> {
  const [held] = await db
    .select({ id: applications.id })
    .from(applications)
    .where(and(eq(applications.id, result.applicationId), eq(applications.status, "filling")));
  if (!held) return false;

  let screenshotKey: string | null = null;
  if (result.screenshot && result.screenshot.byteLength > 0) {
    screenshotKey = `screenshots/${held.id}.png`;
    await store.put(screenshotKey, result.screenshot, "image/png");
  }

  // "filled" means every answer is on the form and submit was not pressed: a dry run.
  // "submitted" is only believed when this server allows real submission.
  if (result.outcome === "submitted" && !realSubmitEnabled()) return false;
  const done = result.outcome === "filled" || result.outcome === "submitted";
  const status = result.outcome === "filled" ? "dry_run" : result.outcome;

  await db
    .update(applications)
    .set({
      status,
      parkReason: done ? null : (result.parkReason ?? result.detail ?? null),
      parkQuestion: result.outcome === "parked" ? (result.detail ?? null) : null,
      screenshotKey,
      submittedAt: result.outcome === "submitted" ? now : null,
      updatedAt: now,
    })
    .where(eq(applications.id, held.id));

  return true;
}

export async function statusCounts(
  db: Db,
  userId = DEFAULT_USER_ID,
): Promise<Record<string, number>> {
  const rows = await db
    .select({ status: applications.status, value: sql<number>`count(*)::int` })
    .from(applications)
    .where(eq(applications.userId, userId))
    .groupBy(applications.status);
  return Object.fromEntries(rows.map((row) => [row.status, row.value]));
}
