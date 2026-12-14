import { and, count, desc, eq, isNotNull, isNull } from "drizzle-orm";

import type { AiClient } from "@/lib/ai";
import type { Db } from "@/lib/db";
import { companies, jobs } from "@/lib/db/schema";
import { getProfile } from "@/lib/profile/repo";
import { getAnswers } from "@/lib/questions/repo";

import { scoreJob } from "./score";

export interface ScoringSummary {
  scored: number;
  remaining: number;
  failed: number;
  /** Why nothing was scored, when that is the case. */
  blocked?: "no_profile";
}

const passedAndUnscored = and(eq(jobs.filterResult, "pass"), isNull(jobs.score));

/** Scores up to `limit` jobs that passed the filters and have no score yet. */
export async function runScoring(
  db: Db,
  ai: AiClient | null,
  limit: number,
): Promise<ScoringSummary> {
  const stored = await getProfile(db);
  if (!stored) return { scored: 0, remaining: 0, failed: 0, blocked: "no_profile" };

  const answers = await getAnswers(db);
  const targetRoles = (answers["target_roles"] ?? "")
    .split(/[\n,]/)
    .map((role) => role.trim())
    .filter(Boolean);

  const queue = await db
    .select({
      id: jobs.id,
      title: jobs.title,
      location: jobs.location,
      description: jobs.description,
      companyName: companies.name,
    })
    .from(jobs)
    .innerJoin(companies, eq(companies.id, jobs.companyId))
    .where(passedAndUnscored)
    .limit(limit);

  let scored = 0;
  let failed = 0;

  async function worker() {
    for (let job = queue.shift(); job; job = queue.shift()) {
      try {
        const result = await scoreJob(job, stored?.data ?? ({} as never), targetRoles, ai);
        await db
          .update(jobs)
          .set({ score: result.score, scoreReason: result.reason })
          .where(eq(jobs.id, job.id));
        scored++;
      } catch (error) {
        console.error("Scoring failed", error instanceof Error ? error.message : error);
        failed++;
      }
    }
  }

  await Promise.all(Array.from({ length: ai ? 4 : 1 }, worker));

  const [left] = await db.select({ value: count() }).from(jobs).where(passedAndUnscored);
  return { scored, failed, remaining: left?.value ?? 0 };
}

/** Scores describe a fit with one profile, so a changed profile makes them all stale. */
export async function clearScores(db: Db): Promise<void> {
  await db.update(jobs).set({ score: null, scoreReason: null }).where(isNotNull(jobs.score));
}

export async function listRankedJobs(db: Db, limit = 50) {
  return db
    .select({
      id: jobs.id,
      title: jobs.title,
      location: jobs.location,
      remote: jobs.remote,
      payMin: jobs.payMin,
      payMax: jobs.payMax,
      payCurrency: jobs.payCurrency,
      applyUrl: jobs.applyUrl,
      score: jobs.score,
      scoreReason: jobs.scoreReason,
      companyName: companies.name,
      platform: jobs.platform,
    })
    .from(jobs)
    .innerJoin(companies, eq(companies.id, jobs.companyId))
    .where(and(eq(jobs.filterResult, "pass"), isNotNull(jobs.score)))
    .orderBy(desc(jobs.score), jobs.title)
    .limit(limit);
}
