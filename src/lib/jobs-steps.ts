import { markStep } from "@/lib/activity";
import type { QueueBlock } from "@/lib/apply/queue";
import type { Db } from "@/lib/db";
import type { IngestSummary } from "@/lib/jobs/ingest";
import type { ScoringSummary } from "@/lib/match/run-scoring";
import { newRunId, plural } from "@/lib/pipeline";

/**
 * The Refresh, Score and Queue buttons on the Jobs page. Each press is one line on the
 * person's Activity page: spinning while it works, then what it did, or that it failed.
 */
export async function trackJobsButton<T>(
  db: Db,
  userId: string,
  step: "refresh" | "score" | "queue",
  working: string,
  work: () => Promise<T>,
  done: (result: T) => string,
): Promise<T> {
  const where = { userId, runId: newRunId(), step };
  await markStep(db, where, "started", working);
  try {
    const result = await work();
    await markStep(db, where, "done", done(result));
    return result;
  } catch (error) {
    await markStep(
      db,
      where,
      "failed",
      `${working.replace(/…$/, "")} failed. Try again in a minute.`,
    );
    throw error;
  }
}

export function refreshMessage(summary: IngestSummary, passed: number): string {
  const unread = summary.failures.length;
  return [
    `Refreshed: ${plural(summary.jobs, "open job")} on company boards`,
    unread ? `, ${plural(unread, "board")} could not be read this time` : "",
    `. ${plural(passed, "job")} passed your filters.`,
  ].join("");
}

export function scoreMessage(summary: ScoringSummary): string {
  if (summary.blocked) return "No resume yet, so nothing to score against.";
  return [
    `Scored ${plural(summary.scored, "job")}.`,
    summary.failed ? ` ${summary.failed} could not be scored.` : "",
    summary.remaining ? ` ${summary.remaining} still to score: press Score jobs again.` : "",
  ].join("");
}

export function queueMessage(result: { queued: number; blocked?: QueueBlock }): string {
  if (result.blocked === "no_profile") return "Upload a resume first, then jobs can be queued.";
  if (result.blocked === "questionnaire_incomplete") {
    return "Answer the questionnaire first, then jobs can be queued.";
  }
  return result.queued
    ? `Queued ${plural(result.queued, "job")} for applying.`
    : "No new jobs scored high enough to apply to.";
}
