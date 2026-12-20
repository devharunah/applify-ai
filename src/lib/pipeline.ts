import { markStep } from "@/lib/activity";
import type { AiClient } from "@/lib/ai";
import { enqueueQualifying } from "@/lib/apply/queue";
import type { Db } from "@/lib/db";
import { profile } from "@/lib/db/schema";
import { checkSome, collectNames, searchTerms } from "@/lib/jobs/discover";
import { ingestAll } from "@/lib/jobs/ingest";
import { seedCompanies } from "@/lib/jobs/repo";
import type { CompanyRef, FeedFetcher } from "@/lib/jobs/types";
import { runFilters } from "@/lib/match/run-filters";
import { runScoring } from "@/lib/match/run-scoring";

/**
 * A run, one step per request, so no single request does too much for a Cloudflare Worker.
 * The browser (Run now) or the scheduled job calls `runStep` again with `next` until it is null.
 */
export const PIPELINE_STEPS = ["discover", "refresh", "filter", "score", "queue"] as const;
export type PipelineStep = (typeof PIPELINE_STEPS)[number];

export const STEP_LABELS: Record<PipelineStep, string> = {
  discover: "Looking for new companies",
  refresh: "Reading company job boards",
  filter: "Checking jobs against your filters",
  score: "Scoring how well jobs fit you",
  queue: "Queueing the best matches",
};

/** Scoring calls the AI once per job; a run scores this many per round, for a few rounds. */
const SCORE_BATCH = 20;
const MAX_SCORE_ROUNDS = 4;

export interface PipelineDeps {
  ai: AiClient | null;
  fetcher: FeedFetcher;
  companies: CompanyRef[];
  discover: boolean;
}

export interface StepRequest {
  runId: string;
  step: PipelineStep;
  round: number;
  /** Whose jobs to filter, score and queue. */
  userIds: string[];
  /** Whose feed shows the shared steps: the person who pressed Run now, or null (everyone). */
  ownerId: string | null;
}

export interface StepResult {
  next: PipelineStep | null;
  round: number;
  /** One line about the step, naming no person: the scheduled job prints it to a public log. */
  message: string;
}

export const isPipelineStep = (value: unknown): value is PipelineStep =>
  typeof value === "string" && (PIPELINE_STEPS as readonly string[]).includes(value);

const after = (step: PipelineStep): PipelineStep | null =>
  PIPELINE_STEPS[PIPELINE_STEPS.indexOf(step) + 1] ?? null;

/** Everyone with an uploaded resume: the people a scheduled run works for. */
export async function peopleWithProfiles(db: Db): Promise<string[]> {
  const rows = await db.selectDistinct({ userId: profile.userId }).from(profile);
  return rows.map((row) => row.userId);
}

/** "1 job", "2 jobs", "2 matches". */
export const plural = (count: number, word: string) =>
  `${count} ${word}${count === 1 ? "" : /(s|x|ch|sh)$/.test(word) ? "es" : "s"}`;

async function shared(db: Db, request: StepRequest, work: () => Promise<string>): Promise<string> {
  const where = { userId: request.ownerId, runId: request.runId, step: request.step };
  await markStep(db, where, "started", `${STEP_LABELS[request.step]}…`);
  try {
    const message = await work();
    await markStep(db, where, "done", message);
    return message;
  } catch (error) {
    await markStep(
      db,
      where,
      "failed",
      `${STEP_LABELS[request.step]} failed. The next run tries again.`,
    );
    throw error;
  }
}

/** Runs a per-person step for each person, recording each in their own feed. */
async function perPerson(
  db: Db,
  request: StepRequest,
  work: (userId: string) => Promise<{ message: string; done: boolean }>,
): Promise<{ messages: string[]; allDone: boolean }> {
  const messages: string[] = [];
  let allDone = true;
  for (const userId of request.userIds) {
    const where = { userId, runId: request.runId, step: request.step };
    if (request.round === 0) await markStep(db, where, "started", `${STEP_LABELS[request.step]}…`);
    try {
      const { message, done } = await work(userId);
      await markStep(db, where, done ? "done" : "started", message);
      messages.push(message);
      allDone &&= done;
    } catch (error) {
      console.error(`${request.step} failed`, error instanceof Error ? error.message : error);
      await markStep(
        db,
        where,
        "failed",
        `${STEP_LABELS[request.step]} failed. The next run tries again.`,
      );
    }
  }
  return { messages, allDone };
}

export async function runStep(
  db: Db,
  deps: PipelineDeps,
  request: StepRequest,
): Promise<StepResult> {
  const next = after(request.step);

  switch (request.step) {
    case "discover": {
      const message = await shared(db, request, async () => {
        if (!deps.discover) return "Skipped: practice job boards are in use.";
        const collected = await collectNames(db, deps.fetcher, await searchTerms(db));
        const checked = await checkSome(db, deps.fetcher);
        const names = checked.found.map((found) => found.name).join(", ");
        return [
          collected.ran
            ? `Found ${plural(collected.newNames, "new company name")} on remote job boards.`
            : "",
          `Checked ${checked.checked} for a board the app can apply on${names ? `: added ${names}` : ""}.`,
          checked.remaining > 0 ? `${checked.remaining} left to check next time.` : "",
        ]
          .filter(Boolean)
          .join(" ");
      });
      return { next, round: 0, message };
    }

    case "refresh": {
      const message = await shared(db, request, async () => {
        await seedCompanies(db, deps.companies);
        const summary = await ingestAll(db, deps.fetcher);
        const failed = summary.failures.length;
        return `${plural(summary.jobs, "open job")} on company boards${failed ? `; ${plural(failed, "board")} could not be read this time` : ""}.`;
      });
      return { next, round: 0, message };
    }

    case "filter": {
      const { messages } = await perPerson(db, request, async (userId) => {
        const counts = await runFilters(db, userId);
        return {
          message: `${plural(counts["pass"] ?? 0, "job")} passed your filters.`,
          done: true,
        };
      });
      return { next, round: 0, message: `Filtered for ${plural(messages.length, "person")}.` };
    }

    case "score": {
      let scoredNow = 0;
      const { allDone } = await perPerson(db, request, async (userId) => {
        const summary = await runScoring(db, deps.ai, SCORE_BATCH, userId);
        scoredNow += summary.scored;
        if (summary.blocked)
          return { message: "No resume yet, so nothing to score against.", done: true };
        const last = summary.remaining === 0 || request.round + 1 >= MAX_SCORE_ROUNDS;
        return {
          message: last
            ? `Scored the jobs that passed${summary.remaining ? `; ${summary.remaining} more next run` : ""}.`
            : `Scoring… ${summary.remaining} to go.`,
          done: last,
        };
      });
      const again = !allDone && request.round + 1 < MAX_SCORE_ROUNDS;
      return {
        next: again ? "score" : next,
        round: again ? request.round + 1 : 0,
        message: `Scored ${plural(scoredNow, "job")}.`,
      };
    }

    case "queue": {
      let total = 0;
      await perPerson(db, request, async (userId) => {
        const result = await enqueueQualifying(db, userId);
        total += result.queued;
        if (result.blocked === "questionnaire_incomplete") {
          return {
            message: "Answer the questionnaire first, then jobs can be queued.",
            done: true,
          };
        }
        return {
          message:
            result.queued > 0
              ? `Queued ${plural(result.queued, "job")} for applying.`
              : "No new jobs scored high enough to apply to.",
          done: true,
        };
      });
      return { next: null, round: 0, message: `Queued ${plural(total, "job")}.` };
    }
  }
}

/** A fresh id for one run, so its steps group together on the Activity page. */
export const newRunId = () => `run-${Date.now().toString(36)}-${crypto.randomUUID().slice(0, 8)}`;
