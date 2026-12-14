import { and, eq } from "drizzle-orm";

import type { Db } from "@/lib/db";
import { DEFAULT_USER_ID, answers } from "@/lib/db/schema";

const PAUSED_KEY = "setting:paused";

export async function isPaused(db: Db, userId = DEFAULT_USER_ID): Promise<boolean> {
  const rows = await db
    .select({ id: answers.id })
    .from(answers)
    .where(and(eq(answers.userId, userId), eq(answers.key, PAUSED_KEY)));
  return rows.length > 0;
}

/** While paused, the worker is handed nothing. A form already being filled is finished. */
export async function setPaused(db: Db, paused: boolean, userId = DEFAULT_USER_ID): Promise<void> {
  if (paused) {
    await db
      .insert(answers)
      .values({
        userId,
        key: PAUSED_KEY,
        question: "Applications paused",
        answer: "yes",
        source: "later",
      })
      .onConflictDoNothing();
  } else {
    await db.delete(answers).where(and(eq(answers.userId, userId), eq(answers.key, PAUSED_KEY)));
  }
}

/**
 * Real submission is off unless the server was started with ALLOW_REAL_SUBMIT=true. The worker
 * needs the same variable in its own environment too: both must agree before submit is pressed.
 */
export const realSubmitEnabled = () => process.env["ALLOW_REAL_SUBMIT"] === "true";
