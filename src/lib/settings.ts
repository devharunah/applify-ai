import { and, eq } from "drizzle-orm";

import type { Db } from "@/lib/db";
import { answers } from "@/lib/db/schema";

const PAUSED_KEY = "setting:paused";
const SEND_KEY = "setting:send_for_real";

export async function isPaused(db: Db, userId: string): Promise<boolean> {
  const rows = await db
    .select({ id: answers.id })
    .from(answers)
    .where(and(eq(answers.userId, userId), eq(answers.key, PAUSED_KEY)));
  return rows.length > 0;
}

/** While paused, the worker is handed nothing. A form already being filled is finished. */
export async function setPaused(db: Db, paused: boolean, userId: string): Promise<void> {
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

/** The person's own switch on the Settings page. Off until they turn it on. */
export async function sendsForReal(db: Db, userId: string): Promise<boolean> {
  const rows = await db
    .select({ id: answers.id })
    .from(answers)
    .where(and(eq(answers.userId, userId), eq(answers.key, SEND_KEY)));
  return rows.length > 0;
}

export async function setSendForReal(db: Db, on: boolean, userId: string): Promise<void> {
  if (on) {
    await db
      .insert(answers)
      .values({
        userId,
        key: SEND_KEY,
        question: "Send applications to employers",
        answer: "yes",
        source: "later",
      })
      .onConflictDoNothing();
  } else {
    await db.delete(answers).where(and(eq(answers.userId, userId), eq(answers.key, SEND_KEY)));
  }
}

/**
 * Whether submit may be pressed on this person's next form: the server allows real submission
 * AND the person has turned on sending. Either switch off means a dry run.
 */
export async function maySubmitFor(db: Db, userId: string): Promise<boolean> {
  return realSubmitEnabled() && (await sendsForReal(db, userId));
}
