import { and, desc, eq } from "drizzle-orm";

import type { Db } from "@/lib/db";
import { applicationAnswers, applications, companies, jobMatches, jobs } from "@/lib/db/schema";

import { PARK_REASON_LABELS, type ParkReason } from "./types";

export type ApplicationStatus = (typeof applications.status.enumValues)[number];

export const STATUS_LABELS: Record<ApplicationStatus, string> = {
  queued: "Queued",
  filling: "Being filled",
  dry_run: "Filled, not sent",
  submitted: "Submitted",
  parked: "Needs you",
  failed: "Failed",
};

/** Turns a stored reason code into a sentence. Unknown codes are shown as they are. */
export const reasonText = (reason: string | null): string | null =>
  reason === null ? null : (PARK_REASON_LABELS[reason as ParkReason] ?? reason);

const summary = {
  id: applications.id,
  status: applications.status,
  parkReason: applications.parkReason,
  parkQuestion: applications.parkQuestion,
  hasScreenshot: applications.screenshotKey,
  submittedAt: applications.submittedAt,
  updatedAt: applications.updatedAt,
  title: jobs.title,
  location: jobs.location,
  score: jobMatches.score,
  applyUrl: jobs.applyUrl,
  platform: jobs.platform,
  companyName: companies.name,
};

export async function listApplications(
  db: Db,
  status: ApplicationStatus | undefined,
  userId: string,
) {
  return db
    .select(summary)
    .from(applications)
    .innerJoin(jobs, eq(jobs.id, applications.jobId))
    .innerJoin(companies, eq(companies.id, jobs.companyId))
    .leftJoin(
      jobMatches,
      and(eq(jobMatches.jobId, applications.jobId), eq(jobMatches.userId, applications.userId)),
    )
    .where(
      and(eq(applications.userId, userId), status ? eq(applications.status, status) : undefined),
    )
    .orderBy(desc(applications.updatedAt))
    .limit(200);
}

export async function getApplication(db: Db, id: string, userId: string) {
  const [application] = await db
    .select({ ...summary, screenshotKey: applications.screenshotKey })
    .from(applications)
    .innerJoin(jobs, eq(jobs.id, applications.jobId))
    .innerJoin(companies, eq(companies.id, jobs.companyId))
    .leftJoin(
      jobMatches,
      and(eq(jobMatches.jobId, applications.jobId), eq(jobMatches.userId, applications.userId)),
    )
    .where(and(eq(applications.id, id), eq(applications.userId, userId)));
  if (!application) return null;

  const answers = await db
    .select()
    .from(applicationAnswers)
    .where(eq(applicationAnswers.applicationId, id))
    .orderBy(applicationAnswers.createdAt, applicationAnswers.id);

  return { ...application, answers };
}

export const isUuid = (value: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
