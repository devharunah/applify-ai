import { eq, inArray } from "drizzle-orm";

import type { Db } from "@/lib/db";
import { companies, jobs } from "@/lib/db/schema";
import { getAnswers } from "@/lib/questions/repo";

import { type FilterResult, filterJob } from "./filters";

const CHUNK = 500;

/** Re-runs the hard filters over every job and stores each verdict. Returns how many got each one. */
export async function runFilters(db: Db): Promise<Record<string, number>> {
  const answers = await getAnswers(db);
  const rows = await db
    .select({
      id: jobs.id,
      title: jobs.title,
      location: jobs.location,
      remote: jobs.remote,
      payMax: jobs.payMax,
      payCurrency: jobs.payCurrency,
      filterResult: jobs.filterResult,
      companyName: companies.name,
    })
    .from(jobs)
    .innerJoin(companies, eq(companies.id, jobs.companyId));

  const changed = new Map<FilterResult, string[]>();
  const counts: Record<string, number> = {};

  for (const row of rows) {
    const result = filterJob(row, answers);
    counts[result] = (counts[result] ?? 0) + 1;
    if (row.filterResult !== result) changed.set(result, [...(changed.get(result) ?? []), row.id]);
  }

  for (const [result, ids] of changed) {
    for (let start = 0; start < ids.length; start += CHUNK) {
      await db
        .update(jobs)
        .set({ filterResult: result })
        .where(inArray(jobs.id, ids.slice(start, start + CHUNK)));
    }
  }

  return counts;
}

export async function filterCounts(db: Db): Promise<Record<string, number>> {
  const rows = await db.select({ filterResult: jobs.filterResult }).from(jobs);
  const counts: Record<string, number> = {};
  for (const row of rows) {
    const key = row.filterResult ?? "unfiltered";
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}
