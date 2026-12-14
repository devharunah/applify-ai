import { eq, isNotNull } from "drizzle-orm";

import type { Db } from "@/lib/db";
import { DEFAULT_USER_ID, answers, applications, jobs, profile } from "@/lib/db/schema";
import type { FileStore } from "@/lib/storage/types";

/**
 * Deletes everything the app holds about the user: the resume file, the profile, every answer,
 * every application with its answer log, and every screenshot. Job listings stay (they are
 * public data) but lose their scores, which described the deleted profile.
 */
export async function deleteAllUserData(
  db: Db,
  store: FileStore,
  userId = DEFAULT_USER_ID,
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
  await db.delete(profile).where(eq(profile.userId, userId));
  await db.update(jobs).set({ score: null, scoreReason: null }).where(isNotNull(jobs.score));

  return { files: keys.length, applications: removed.length };
}
