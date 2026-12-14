import { count, eq } from "drizzle-orm";

import type { Db } from "@/lib/db";
import { DEFAULT_USER_ID, answers, applications, profile, user } from "@/lib/db/schema";

/**
 * Before sign-in existed, everything was saved under one placeholder id. The very first
 * account takes those rows over, so nothing entered earlier is lost. Later accounts start
 * empty. Returns whether anything was handed over.
 */
export async function claimUnownedData(db: Db, userId: string): Promise<boolean> {
  const [row] = await db.select({ value: count() }).from(user);
  if ((row?.value ?? 0) !== 1) return false;

  const moved = await db
    .update(profile)
    .set({ userId })
    .where(eq(profile.userId, DEFAULT_USER_ID))
    .returning({ id: profile.id });
  await db.update(answers).set({ userId }).where(eq(answers.userId, DEFAULT_USER_ID));
  await db.update(applications).set({ userId }).where(eq(applications.userId, DEFAULT_USER_ID));

  return moved.length > 0;
}
