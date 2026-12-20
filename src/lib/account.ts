import { eq } from "drizzle-orm";

import { deleteActivity } from "@/lib/activity";
import { clearMessages } from "@/lib/assistant/repo";
import type { Db } from "@/lib/db";
import { answers, applications, jobMatches, profile, user } from "@/lib/db/schema";
import type { FileStore } from "@/lib/storage/types";

/**
 * Deletes everything the app holds about the user: the resume file, the profile, every answer,
 * every application with its answer log, every screenshot, and their job filters and scores.
 * Job listings stay: they are public and shared. Other people's data is untouched.
 */
export async function deleteAllUserData(
  db: Db,
  store: FileStore,
  userId: string,
): Promise<{ files: number; applications: number }> {
  const [stored] = await db
    .select({ key: profile.resumeKey })
    .from(profile)
    .where(eq(profile.userId, userId));
  const shots = await db
    .select({ key: applications.screenshotKey })
    .from(applications)
    .where(eq(applications.userId, userId));

  const keys = [stored?.key, ...shots.map((row) => row.key)].filter((key): key is string =>
    Boolean(key),
  );
  for (const key of keys) await store.delete(key);

  // Answer logs go with their applications (cascade).
  const removed = await db
    .delete(applications)
    .where(eq(applications.userId, userId))
    .returning({ id: applications.id });
  await db.delete(answers).where(eq(answers.userId, userId));
  await deleteActivity(db, userId);
  await clearMessages(db, userId);
  await db.delete(profile).where(eq(profile.userId, userId));
  await db.delete(jobMatches).where(eq(jobMatches.userId, userId));

  return { files: keys.length, applications: removed.length };
}

/** Deletes everything held about the person, then the account itself: sign-in, sessions, all. */
export async function deleteAccount(
  db: Db,
  store: FileStore,
  userId: string,
): Promise<{ files: number; applications: number }> {
  const removed = await deleteAllUserData(db, store, userId);
  // Sessions and the password hash go with the user row (cascade).
  await db.delete(user).where(eq(user.id, userId));
  return removed;
}
