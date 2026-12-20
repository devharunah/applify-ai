import { and, desc, eq, gte, isNull, or } from "drizzle-orm";

import type { Db } from "@/lib/db";
import { activity } from "@/lib/db/schema";

export type ActivityStatus = "started" | "done" | "failed";

export interface ActivityEntry {
  id: string;
  runId: string;
  step: string;
  status: ActivityStatus;
  message: string;
  shared: boolean;
  /** Finished, but the person has something to do (a parked job). */
  attention: boolean;
  at: string;
}

/** A step left "started" this long ago is taken to have stopped, so the page stops spinning. */
const STALE_MS = 20 * 60 * 1000;

/**
 * Records where a step stands. One row per run, step and person: the first call adds it, later
 * calls update it, so a step shows as one line that goes from spinning to done or failed.
 */
export async function markStep(
  db: Db,
  input: { userId: string | null; runId: string; step: string },
  status: ActivityStatus,
  message: string,
  attention = false,
): Promise<void> {
  const detail = attention ? { attention: true } : null;
  const who = input.userId === null ? isNull(activity.userId) : eq(activity.userId, input.userId);
  const updated = await db
    .update(activity)
    .set({ status, message, detail, updatedAt: new Date() })
    .where(and(eq(activity.runId, input.runId), eq(activity.step, input.step), who))
    .returning({ id: activity.id });
  if (updated.length === 0) await db.insert(activity).values({ ...input, status, message, detail });
}

/** This person's activity and the shared steps, newest first. Nobody else's. */
export async function listActivity(db: Db, userId: string, limit = 60): Promise<ActivityEntry[]> {
  const rows = await db
    .select()
    .from(activity)
    .where(or(eq(activity.userId, userId), isNull(activity.userId)))
    .orderBy(desc(activity.createdAt))
    .limit(limit);
  const staleBefore = Date.now() - STALE_MS;

  return rows.map((row) => ({
    id: row.id,
    runId: row.runId,
    step: row.step,
    // A step that never finished (a stopped run) is shown as failed, not spinning for ever.
    status:
      row.status === "started" && row.updatedAt.getTime() < staleBefore ? "failed" : row.status,
    message: row.message,
    shared: row.userId === null,
    attention: (row.detail as { attention?: unknown } | null)?.attention === true,
    at: row.createdAt.toISOString(),
  }));
}

/** True while anything for this person (or shared) has started recently and not finished. */
export async function isBusy(db: Db, userId: string): Promise<boolean> {
  const rows = await db
    .select({ id: activity.id })
    .from(activity)
    .where(
      and(
        or(eq(activity.userId, userId), isNull(activity.userId)),
        eq(activity.status, "started"),
        gte(activity.updatedAt, new Date(Date.now() - STALE_MS)),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

export async function deleteActivity(db: Db, userId: string): Promise<void> {
  await db.delete(activity).where(eq(activity.userId, userId));
}
