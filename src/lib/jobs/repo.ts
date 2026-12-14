import { and, count, eq, inArray, lt, notInArray, sql } from "drizzle-orm";

import type { Db } from "@/lib/db";
import { applications, companies, jobs } from "@/lib/db/schema";

import type { CompanyRef, NormalizedJob } from "./types";

/** Adds any company on the list that is not in the table yet. Never removes or re-activates one. */
export async function seedCompanies(db: Db, list: CompanyRef[]): Promise<void> {
  if (list.length === 0) return;
  await db.insert(companies).values(list).onConflictDoNothing();
}

export async function listActiveCompanies(db: Db) {
  return db.select().from(companies).where(eq(companies.active, true)).orderBy(companies.name);
}

const CHUNK = 100;

/**
 * Stores a company's current jobs. A job already known is refreshed in place (its score is
 * kept); one that left the feed is removed unless an application points at it.
 */
export async function replaceCompanyJobs(
  db: Db,
  companyId: string,
  incoming: NormalizedJob[],
): Promise<{ stored: number; removed: number }> {
  const seenAt = new Date();

  for (let start = 0; start < incoming.length; start += CHUNK) {
    const chunk = incoming
      .slice(start, start + CHUNK)
      .map((job) => ({ ...job, companyId, lastSeenAt: seenAt }));

    await db
      .insert(jobs)
      .values(chunk)
      .onConflictDoUpdate({
        target: [jobs.platform, jobs.externalId],
        set: {
          title: sql`excluded.title`,
          location: sql`excluded.location`,
          remote: sql`excluded.remote`,
          description: sql`excluded.description`,
          payMin: sql`excluded.pay_min`,
          payMax: sql`excluded.pay_max`,
          payCurrency: sql`excluded.pay_currency`,
          applyUrl: sql`excluded.apply_url`,
          lastSeenAt: sql`excluded.last_seen_at`,
        },
      });
  }

  const applied = db.select({ id: applications.jobId }).from(applications);
  const removed = await db
    .delete(jobs)
    .where(
      and(eq(jobs.companyId, companyId), lt(jobs.lastSeenAt, seenAt), notInArray(jobs.id, applied)),
    )
    .returning({ id: jobs.id });

  return { stored: incoming.length, removed: removed.length };
}

export async function jobCountsByCompany(db: Db) {
  return db
    .select({
      id: companies.id,
      name: companies.name,
      platform: companies.platform,
      jobs: count(jobs.id),
    })
    .from(companies)
    .leftJoin(jobs, eq(jobs.companyId, companies.id))
    .where(eq(companies.active, true))
    .groupBy(companies.id)
    .orderBy(companies.name);
}

export async function deleteJobsFor(db: Db, companyIds: string[]): Promise<void> {
  if (companyIds.length > 0) await db.delete(jobs).where(inArray(jobs.companyId, companyIds));
}
