import { and, eq, sql } from "drizzle-orm";

import type { Db } from "@/lib/db";
import { answers, companies, jobMatches, jobs } from "@/lib/db/schema";
import { getAnswers } from "@/lib/questions/repo";

import { type FilterResult, filterJob } from "./filters";

const CHUNK = 500;

/**
 * Re-runs one person's hard filters over every job and stores each verdict for them.
 * Returns how many jobs got each verdict.
 */
export async function runFilters(db: Db, userId: string): Promise<Record<string, number>> {
  const given = await getAnswers(db, userId);
  const rows = await db
    .select({
      id: jobs.id,
      title: jobs.title,
      location: jobs.location,
      remote: jobs.remote,
      payMax: jobs.payMax,
      payCurrency: jobs.payCurrency,
      filterResult: jobMatches.filterResult,
      companyName: companies.name,
    })
    .from(jobs)
    .innerJoin(companies, eq(companies.id, jobs.companyId))
    .leftJoin(jobMatches, and(eq(jobMatches.jobId, jobs.id), eq(jobMatches.userId, userId)));

  const changed = new Map<FilterResult, string[]>();
  const counts: Record<string, number> = {};

  for (const row of rows) {
    const result = filterJob(row, given);
    counts[result] = (counts[result] ?? 0) + 1;
    if (row.filterResult !== result) changed.set(result, [...(changed.get(result) ?? []), row.id]);
  }

  for (const [result, ids] of changed) {
    for (let start = 0; start < ids.length; start += CHUNK) {
      await db
        .insert(jobMatches)
        .values(
          ids.slice(start, start + CHUNK).map((jobId) => ({ userId, jobId, filterResult: result })),
        )
        .onConflictDoUpdate({
          target: [jobMatches.userId, jobMatches.jobId],
          set: { filterResult: result, updatedAt: new Date() },
        });
    }
  }

  return counts;
}

/**
 * After new jobs arrive, everyone who has answered the questions gets them filtered, so the
 * worker can queue them for each person. Returns the verdicts for `userId`.
 */
export async function runFiltersForEveryone(
  db: Db,
  userId: string,
): Promise<Record<string, number>> {
  const people = await db.selectDistinct({ userId: answers.userId }).from(answers);
  for (const person of people) {
    if (person.userId !== userId) await runFilters(db, person.userId);
  }
  return runFilters(db, userId);
}

/** How many jobs got each verdict for one person. Jobs not filtered for them yet count as `unfiltered`. */
export async function filterCounts(db: Db, userId: string): Promise<Record<string, number>> {
  const rows = await db
    .select({ filterResult: jobMatches.filterResult, value: sql<number>`count(*)::int` })
    .from(jobs)
    .leftJoin(jobMatches, and(eq(jobMatches.jobId, jobs.id), eq(jobMatches.userId, userId)))
    .groupBy(jobMatches.filterResult);
  return Object.fromEntries(rows.map((row) => [row.filterResult ?? "unfiltered", row.value]));
}
