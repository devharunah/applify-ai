import { markStep } from "@/lib/activity";
import type { AiClient } from "@/lib/ai";
import { enqueueQualifying, statusCounts } from "@/lib/apply/queue";
import type { Db } from "@/lib/db";
import { dispatchConfigured, startHostedWorker } from "@/lib/github-dispatch";
import type { CompanyRef, FeedFetcher } from "@/lib/jobs/types";
import { filterCounts } from "@/lib/match/run-filters";
import { listRankedJobs } from "@/lib/match/run-scoring";
import { type PipelineStep, STEP_LABELS, newRunId, runStep } from "@/lib/pipeline";
import { getProfile } from "@/lib/profile/repo";
import { QUESTIONS } from "@/lib/questions/definitions";
import { getAnswers, setTargetRoles } from "@/lib/questions/repo";
import { isPaused, maySubmitFor } from "@/lib/settings";

import { answers as answersTable } from "@/lib/db/schema";

/**
 * What the assistant may do. Each tool is a thin wrapper over code the pages already use, and
 * acts only for the signed-in person. Deliberately missing: turning on real submission (Settings
 * only), answering a parked job's questions (Questions only), and editing the profile or resume.
 */
export const TOOL_NAMES = [
  "get_status",
  "update_search",
  "find_jobs",
  "list_top_jobs",
  "explain_job",
  "queue_jobs",
  "start_applying",
] as const;
export type ToolName = (typeof TOOL_NAMES)[number];

export const TOOL_LABELS: Record<ToolName, string> = {
  get_status: "Checking where things stand",
  update_search: "Updating your search",
  find_jobs: "Finding and scoring jobs",
  list_top_jobs: "Listing your best matches",
  explain_job: "Looking at one job",
  queue_jobs: "Queueing the best matches",
  start_applying: "Starting to fill forms",
};

/** The arguments any tool may take; each tool reads only its own. */
export const WORK_MODES = ["Any", "Remote only", "Hybrid", "On-site"] as const;
export type WorkMode = (typeof WORK_MODES)[number];

export interface ToolArgs {
  roles?: string[] | null;
  workMode?: WorkMode | null;
  workCountries?: string[] | null;
  minScore?: number | null;
  jobNumber?: number | null;
  limit?: number | null;
}

export interface ToolContext {
  db: Db;
  userId: string;
  ai: AiClient | null;
  fetcher: FeedFetcher;
  companies: CompanyRef[];
  discover: boolean;
  /** Reports progress inside a long tool, such as each step of finding jobs. */
  progress: (message: string) => void;
}

export interface ToolResult {
  /** One line shown under the step, and given back to the model. */
  summary: string;
  /** Anything else the model needs to answer, such as the list of jobs. */
  data?: unknown;
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

async function upsertAnswer(db: Db, userId: string, key: string, answer: string) {
  const question = QUESTIONS.find((candidate) => candidate.key === key)?.label ?? key;
  await db
    .insert(answersTable)
    .values({ userId, key, question, answer, source: "questionnaire" })
    .onConflictDoUpdate({
      target: [answersTable.userId, answersTable.key],
      set: { answer, question, updatedAt: new Date() },
    });
}

async function topJobs(ctx: ToolContext, limit: number) {
  const answers = await getAnswers(ctx.db, ctx.userId);
  const threshold = Number(answers["min_match_score"] ?? 75);
  const jobs = await listRankedJobs(ctx.db, ctx.userId, limit, 40);
  return {
    threshold,
    jobs: jobs.map((job, index) => ({
      number: index + 1,
      title: job.title,
      company: job.companyName,
      location: job.location ?? (job.remote ? "Remote" : "Not given"),
      score: job.score,
      reason: job.scoreReason,
      qualifies: (job.score ?? 0) >= threshold,
      url: job.applyUrl,
    })),
  };
}

export async function runTool(
  name: ToolName,
  args: ToolArgs,
  ctx: ToolContext,
): Promise<ToolResult> {
  const { db, userId } = ctx;
  switch (name) {
    case "get_status": {
      const [stored, answers, filters, statuses, paused, sending] = await Promise.all([
        getProfile(db, userId),
        getAnswers(db, userId),
        filterCounts(db, userId),
        statusCounts(db, userId),
        isPaused(db, userId),
        maySubmitFor(db, userId),
      ]);
      const status = {
        hasResume: Boolean(stored),
        headline: stored?.data.headline ?? null,
        suggestedRoles: stored?.refinement?.suggestedRoles.map((role) => role.title) ?? [],
        search: {
          roles: answers["target_roles"] ?? null,
          workMode: answers["work_mode"] ?? null,
          workCountries: answers["work_countries"] ?? null,
          minScore: answers["min_match_score"] ?? null,
        },
        jobsPassingFilters: filters["pass"] ?? 0,
        applications: statuses,
        paused,
        sendsForReal: sending,
      };
      const queued = statuses["queued"] ?? 0;
      return {
        summary: stored
          ? `${plural(status.jobsPassingFilters, "job")} pass your filters; ${queued} queued${paused ? "; applying is paused" : ""}.`
          : "No resume uploaded yet.",
        data: status,
      };
    }

    case "update_search": {
      const changed: string[] = [];
      if (args.roles && args.roles.length > 0) {
        const roles = await setTargetRoles(db, args.roles.slice(0, 6), userId);
        if (roles) changed.push(`roles: ${roles}`);
      }
      if (args.workMode) {
        await upsertAnswer(db, userId, "work_mode", args.workMode);
        changed.push(`work mode: ${args.workMode}`);
      }
      if (args.workCountries && args.workCountries.length > 0) {
        const places = args.workCountries
          .map((place) => place.trim())
          .filter(Boolean)
          .slice(0, 10)
          .join(", ");
        await upsertAnswer(db, userId, "work_countries", places);
        changed.push(`countries: ${places}`);
      }
      if (typeof args.minScore === "number") {
        const score = Math.max(40, Math.min(95, Math.round(args.minScore)));
        await upsertAnswer(db, userId, "min_match_score", String(score));
        changed.push(`lowest score to apply: ${score}`);
      }
      return { summary: changed.length ? `Saved ${changed.join("; ")}.` : "Nothing to change." };
    }

    case "find_jobs": {
      const runId = newRunId();
      let step: PipelineStep | null = "discover";
      let round = 0;
      const lines: string[] = [];
      for (let call = 0; step && call < 12; call += 1) {
        ctx.progress(`${STEP_LABELS[step]}…`);
        const result = await runStep(
          db,
          { ai: ctx.ai, fetcher: ctx.fetcher, companies: ctx.companies, discover: ctx.discover },
          { runId, step, round, userIds: [userId], ownerId: userId },
        );
        lines.push(result.message);
        step = result.next;
        round = result.round;
      }
      const { jobs, threshold } = await topJobs(ctx, 5);
      const qualifying = jobs.filter((job) => job.qualifies).length;
      return {
        summary: `${plural(jobs.length, "good match")} found; ${qualifying} at ${threshold} or more.`,
        data: { steps: lines, top: jobs },
      };
    }

    case "list_top_jobs": {
      const limit = Math.max(1, Math.min(10, args.limit ?? 5));
      const { jobs, threshold } = await topJobs(ctx, limit);
      return {
        summary: jobs.length
          ? `Your ${plural(jobs.length, "best match")}.`
          : "No scored matches yet.",
        data: { threshold, jobs },
      };
    }

    case "explain_job": {
      const { jobs } = await topJobs(ctx, 10);
      const job = jobs.find((candidate) => candidate.number === args.jobNumber);
      if (!job) return { summary: "That job is not in your top ten.", data: null };
      return { summary: `${job.title} at ${job.company}: ${job.score}.`, data: job };
    }

    case "queue_jobs": {
      const result = await enqueueQualifying(db, userId);
      if (result.blocked === "questionnaire_incomplete") {
        return { summary: "The questionnaire is not finished, so nothing can be queued yet." };
      }
      if (result.blocked === "no_profile") return { summary: "Upload a resume first." };
      return {
        summary: result.queued
          ? `Queued ${plural(result.queued, "job")}.`
          : "No new jobs scored high enough.",
      };
    }

    case "start_applying": {
      const where = { userId, runId: `worker-${Date.now().toString(36)}`, step: "worker" };
      if (!dispatchConfigured()) {
        await markStep(
          db,
          where,
          "done",
          "Queued forms are filled at the next half hour, when the worker runs.",
        );
        return { summary: "Forms are filled at the next half hour, when the worker runs." };
      }
      const started = await startHostedWorker();
      await markStep(
        db,
        where,
        started ? "done" : "failed",
        started ? "Started the worker from the assistant." : "Could not start the worker now.",
      );
      return {
        summary: started
          ? "Started filling forms. They appear on Activity as they are done."
          : "Could not start it now; it runs at the next half hour anyway.",
      };
    }
  }
}
