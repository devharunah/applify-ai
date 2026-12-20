import { and, asc, count, desc, eq, gte, inArray, lt, min, notInArray, sql } from "drizzle-orm";

import { markStep } from "@/lib/activity";
import type { AiClient } from "@/lib/ai";
import type { Db } from "@/lib/db";
import { applicationAnswers, applications, companies, jobMatches, jobs } from "@/lib/db/schema";
import type { FeedFetcher, Platform } from "@/lib/jobs/types";
import { getProfile } from "@/lib/profile/repo";
import { getAnswers } from "@/lib/questions/repo";
import { isQuestionnaireComplete } from "@/lib/questions/validate";
import { isPaused, maySubmitFor, realSubmitEnabled } from "@/lib/settings";
import type { FileStore } from "@/lib/storage/types";

import { greenhouseFormUrl, greenhouseQuestionsUrl, parseGreenhouseQuestions } from "./greenhouse";
import { planApplication } from "./plan";
import { reasonText } from "./repo";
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

/** Puts every job that qualifies for this person, and has no application of theirs yet, in their queue. */
export async function enqueueQualifying(
  db: Db,
  userId: string,
): Promise<{ queued: number; blocked?: QueueBlock }> {
  if (!(await getProfile(db, userId))) return { queued: 0, blocked: "no_profile" };

  const answers = await getAnswers(db, userId);
  if (!isQuestionnaireComplete(answers)) return { queued: 0, blocked: "questionnaire_incomplete" };

  const threshold = Number(answers["min_match_score"] ?? 75);
  const already = db
    .select({ id: applications.jobId })
    .from(applications)
    .where(eq(applications.userId, userId));
  const qualifying = await db
    .select({ id: jobs.id })
    .from(jobMatches)
    .innerJoin(jobs, eq(jobs.id, jobMatches.jobId))
    .where(
      and(
        eq(jobMatches.userId, userId),
        eq(jobMatches.filterResult, "pass"),
        gte(jobMatches.score, threshold),
        inArray(jobs.platform, SUPPORTED_PLATFORMS),
        notInArray(jobs.id, already),
      ),
    );

  if (qualifying.length === 0) return { queued: 0 };

  const inserted = await db
    .insert(applications)
    .values(qualifying.map((job) => ({ userId, jobId: job.id })))
    .onConflictDoNothing()
    .returning({ id: applications.id });

  return { queued: inserted.length };
}

const startOfDay = (now: Date) =>
  new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

/** How long a row may stay "filling" before its worker is taken to have stopped. */
const STALE_FILLING_MS = 15 * 60 * 1000;

/** How many forms this person has had filled (or being filled) since midnight UTC. */
export async function sentToday(db: Db, now: Date, userId: string): Promise<number> {
  const [row] = await db
    .select({ value: count() })
    .from(applications)
    .where(
      and(
        eq(applications.userId, userId),
        inArray(applications.status, ["dry_run", "submitted", "filling"]),
        gte(applications.updatedAt, startOfDay(now)),
      ),
    );
  return row?.value ?? 0;
}

/**
 * A worker that stopped mid-form (a crash, or a hosted run cut off at its time limit) leaves a
 * row "filling". In dry-run it goes back in the queue. With real submission on, the worker may
 * already have pressed submit, and submit is never pressed twice, so it is parked for a person.
 */
async function requeueAbandoned(db: Db, now: Date) {
  const stale = and(
    eq(applications.status, "filling"),
    lt(applications.updatedAt, new Date(now.getTime() - STALE_FILLING_MS)),
  );
  const next = realSubmitEnabled()
    ? { status: "parked" as const, parkReason: "submit_unconfirmed" satisfies ParkReason }
    : { status: "queued" as const };
  await db
    .update(applications)
    .set({ ...next, updatedAt: now })
    .where(stale);
}

/** People with something queued, longest-waiting first, so nobody's queue starves another's. */
async function peopleWaiting(db: Db): Promise<string[]> {
  const rows = await db
    .select({ userId: applications.userId, since: min(applications.updatedAt) })
    .from(applications)
    .where(eq(applications.status, "queued"))
    .groupBy(applications.userId)
    .orderBy(asc(min(applications.updatedAt)));
  return rows.map((row) => row.userId);
}

async function claimNext(db: Db, now: Date, userId: string) {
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
    .leftJoin(
      jobMatches,
      and(eq(jobMatches.jobId, applications.jobId), eq(jobMatches.userId, applications.userId)),
    )
    .where(and(eq(applications.userId, userId), eq(applications.status, "queued")))
    .orderBy(desc(jobMatches.score), applications.createdAt)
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
  if (status === "parked") {
    await noteApplication(
      db,
      applicationId,
      "done",
      (job) => `Parked ${job}: ${reasonText(reason ?? null) ?? "it needs you"}.`,
      true,
    );
  }
}

/**
 * Shows what happened to one application on its owner's Activity page. Each application is its
 * own line, keyed by its id, that goes from "filling" to its outcome.
 */
async function noteApplication(
  db: Db,
  applicationId: string,
  status: "started" | "done" | "failed",
  message: (job: string) => string,
  attention = false,
): Promise<void> {
  const [row] = await db
    .select({ userId: applications.userId, title: jobs.title, company: companies.name })
    .from(applications)
    .innerJoin(jobs, eq(jobs.id, applications.jobId))
    .innerJoin(companies, eq(companies.id, jobs.companyId))
    .where(eq(applications.id, applicationId));
  if (!row) return;
  await markStep(
    db,
    { userId: row.userId, runId: applicationId, step: "apply" },
    status,
    message(`${row.title} at ${row.company}`),
    attention,
  );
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

type Idle = Extract<NextJob, { kind: "idle" }>["reason"];

/**
 * Hands the worker its next form, fully planned. People take turns: whoever has waited
 * longest goes first, and someone paused, over their daily limit or without a resume is
 * skipped rather than blocking everyone else. Jobs that turn out to need their owner (a risky
 * question, a missing consent) are parked here, before any browser opens.
 */
export async function prepareNext(
  db: Db,
  ai: AiClient | null,
  fetcher: FeedFetcher,
  now = new Date(),
): Promise<NextJob> {
  await requeueAbandoned(db, now);

  let reason: Idle = "empty";
  for (const userId of await peopleWaiting(db)) {
    const next = await prepareFor(db, ai, fetcher, now, userId);
    if (next.kind === "job") return next;
    // Say why the queue is stuck for the first person, if not simply empty.
    if (reason === "empty") reason = next.reason;
  }
  return { kind: "idle", reason };
}

/** Hands a form to the worker, and shows on the owner's Activity page that it is being filled. */
async function handOut(db: Db, job: Extract<NextJob, { kind: "job" }>): Promise<NextJob> {
  await noteApplication(db, job.applicationId, "started", (name) =>
    job.submit ? `Filling and sending the form for ${name}…` : `Filling the form for ${name}…`,
  );
  return job;
}

async function prepareFor(
  db: Db,
  ai: AiClient | null,
  fetcher: FeedFetcher,
  now: Date,
  userId: string,
): Promise<NextJob> {
  const stored = await getProfile(db, userId);
  if (!stored?.resumeKey) return { kind: "idle", reason: "no_profile" };

  if (await isPaused(db, userId)) return { kind: "idle", reason: "paused" };

  const answers = await getAnswers(db, userId);
  const limit = Number(answers["daily_limit"] ?? 15);

  for (;;) {
    if ((await sentToday(db, now, userId)) >= limit) return { kind: "idle", reason: "daily_limit" };

    const next = await claimNext(db, now, userId);
    if (!next) return { kind: "idle", reason: "empty" };

    const pageUrl = trustedFormUrl(next.platform, next.applyUrl);
    if (pageUrl) {
      return handOut(db, {
        kind: "job",
        applicationId: next.id,
        platform: next.platform,
        formUrl: pageUrl,
        title: next.title,
        companyName: next.companyName,
        fields: null,
        resumeFilename: stored.resumeFilename ?? "resume.pdf",
        submit: await maySubmitFor(db, userId),
      });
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

    return handOut(db, {
      kind: "job",
      applicationId: next.id,
      platform: next.platform,
      formUrl: source.formUrl(next.boardToken, next.externalId),
      title: next.title,
      companyName: next.companyName,
      fields: plan.fields,
      resumeFilename: stored.resumeFilename ?? "resume.pdf",
      submit: await maySubmitFor(db, userId),
    });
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
      userId: applications.userId,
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
  if (!held) return { kind: "refused" };
  // The plan is built from the profile of the person who owns this application, nobody else's.
  const stored = await getProfile(db, held.userId);
  if (!stored) return { kind: "refused" };

  const plan = await planApplication(
    fields,
    {
      profile: stored.data,
      answers: await getAnswers(db, held.userId),
      job: { ...held, id: held.jobId },
    },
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
    .select({ id: applications.id, userId: applications.userId })
    .from(applications)
    .where(and(eq(applications.id, result.applicationId), eq(applications.status, "filling")));
  if (!held) return false;

  let screenshotKey: string | null = null;
  if (result.screenshot && result.screenshot.byteLength > 0) {
    screenshotKey = `screenshots/${held.userId}/${held.id}.png`;
    await store.put(screenshotKey, result.screenshot, "image/png");
  }

  // "filled" means every answer is on the form and submit was not pressed: a dry run.
  // "submitted" is only believed when this server allows real submission.
  if (result.outcome === "submitted" && !realSubmitEnabled()) return false;
  const done = result.outcome === "filled" || result.outcome === "submitted";
  const reason = reasonText(result.parkReason ?? null);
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

  const parked = result.outcome === "parked";
  await noteApplication(
    db,
    held.id,
    result.outcome === "failed" ? "failed" : "done",
    (job) => {
      switch (result.outcome) {
        case "submitted":
          return `Sent your application for ${job}.`;
        case "filled":
          return `Filled the form for ${job}. Dry run: it was not sent.`;
        case "parked":
          return `Parked ${job}: ${reason ?? "it needs you"}.`;
        case "failed":
          return `Could not fill the form for ${job}. It will not be tried again by itself.`;
      }
    },
    parked,
  );
  return true;
}

/**
 * Where the resume for an application the worker is filling right now is stored. Nothing for
 * any other application, so the worker can only ever fetch the file it is about to attach.
 */
export async function resumeKeyForFilling(db: Db, applicationId: string): Promise<string | null> {
  const [held] = await db
    .select({ userId: applications.userId })
    .from(applications)
    .where(and(eq(applications.id, applicationId), eq(applications.status, "filling")));
  if (!held) return null;
  return (await getProfile(db, held.userId))?.resumeKey ?? null;
}

export async function statusCounts(db: Db, userId: string): Promise<Record<string, number>> {
  const rows = await db
    .select({ status: applications.status, value: sql<number>`count(*)::int` })
    .from(applications)
    .where(eq(applications.userId, userId))
    .groupBy(applications.status);
  return Object.fromEntries(rows.map((row) => [row.status, row.value]));
}
