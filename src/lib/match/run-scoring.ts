import { and, count, desc, eq, gte, isNotNull, isNull } from "drizzle-orm";

import type { AiClient } from "@/lib/ai";
import type { Db } from "@/lib/db";
import { companies, jobMatches, jobs } from "@/lib/db/schema";
import { getProfile } from "@/lib/profile/repo";
import { getAnswers } from "@/lib/questions/repo";

import { type WhereTheyWork, countriesOf, scoreJob } from "./score";

export interface ScoringSummary {
  scored: number;
  remaining: number;
  failed: number;
  /** Why nothing was scored, when that is the case. */
  blocked?: "no_profile";
}

const passedAndUnscored = (userId: string) =>
  and(eq(jobMatches.userId, userId), eq(jobMatches.filterResult, "pass"), isNull(jobMatches.score));

/** Scores up to `limit` of one person's jobs that passed their filters and have no score yet. */
export async function runScoring(
  db: Db,
  ai: AiClient | null,
  limit: number,
  userId: string,
): Promise<ScoringSummary> {
  const stored = await getProfile(db, userId);
  if (!stored) return { scored: 0, remaining: 0, failed: 0, blocked: "no_profile" };

  const candidate = stored.data;
  const answers = await getAnswers(db, userId);
  const targetRoles = (answers["target_roles"] ?? "")
    .split(/[\n,]/)
    .map((role) => role.trim())
    .filter(Boolean);
  const where: WhereTheyWork = {
    livesIn: countriesOf(stored.data.location),
    canWorkIn: (answers["work_countries"] ?? "")
      .split(/[\n,]/)
      .map((place) => place.trim())
      .filter(Boolean),
    workMode: answers["work_mode"] ?? "Any",
  };

  const queue = await db
    .select({
      matchId: jobMatches.id,
      id: jobs.id,
      title: jobs.title,
      location: jobs.location,
      description: jobs.description,
      companyName: companies.name,
    })
    .from(jobMatches)
    .innerJoin(jobs, eq(jobs.id, jobMatches.jobId))
    .innerJoin(companies, eq(companies.id, jobs.companyId))
    .where(passedAndUnscored(userId))
    .limit(limit);

  let scored = 0;
  let failed = 0;

  async function worker() {
    for (let job = queue.shift(); job; job = queue.shift()) {
      try {
        const result = await scoreJob(job, candidate, targetRoles, ai, where);
        await db
          .update(jobMatches)
          .set({ score: result.score, scoreReason: result.reason, updatedAt: new Date() })
          .where(eq(jobMatches.id, job.matchId));
        scored++;
      } catch (error) {
        console.error("Scoring failed", error instanceof Error ? error.message : error);
        failed++;
      }
    }
  }

  await Promise.all(Array.from({ length: ai ? 4 : 1 }, worker));

  const [left] = await db
    .select({ value: count() })
    .from(jobMatches)
    .where(passedAndUnscored(userId));
  return { scored, failed, remaining: left?.value ?? 0 };
}

/** Scores describe a fit with one profile, so a changed profile makes that person's scores stale. */
export async function clearScores(db: Db, userId: string): Promise<void> {
  await db
    .update(jobMatches)
    .set({ score: null, scoreReason: null })
    .where(and(eq(jobMatches.userId, userId), isNotNull(jobMatches.score)));
}

/** How many of one person's passing jobs have a score. */
export async function scoredCount(db: Db, userId: string): Promise<number> {
  const [row] = await db
    .select({ value: count(jobMatches.score) })
    .from(jobMatches)
    .where(and(eq(jobMatches.userId, userId), eq(jobMatches.filterResult, "pass")));
  return row?.value ?? 0;
}

/** Scored jobs that passed the filters, best first. `minScore` hides weak matches. */
export async function listRankedJobs(db: Db, userId: string, limit = 50, minScore = 0) {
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
      score: jobMatches.score,
      scoreReason: jobMatches.scoreReason,
      companyName: companies.name,
      platform: jobs.platform,
    })
    .from(jobMatches)
    .innerJoin(jobs, eq(jobs.id, jobMatches.jobId))
    .innerJoin(companies, eq(companies.id, jobs.companyId))
    .where(
      and(
        eq(jobMatches.userId, userId),
        eq(jobMatches.filterResult, "pass"),
        isNotNull(jobMatches.score),
        gte(jobMatches.score, minScore),
      ),
    )
    .orderBy(desc(jobMatches.score), jobs.title)
    .limit(limit);
}
