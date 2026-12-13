import { eq } from "drizzle-orm";

import { DEFAULT_USER_ID, type Db } from "@/lib/db";
import { profile } from "@/lib/db/schema";

import { type Profile, emptyProfile, profileSchema } from "./schema";

export interface StoredProfile {
  data: Profile;
  resumeKey: string | null;
  resumeFilename: string | null;
  confirmedAt: Date | null;
  parseMethod: string | null;
  updatedAt: Date;
}

export async function getProfile(db: Db, userId = DEFAULT_USER_ID): Promise<StoredProfile | null> {
  const [row] = await db.select().from(profile).where(eq(profile.userId, userId)).limit(1);
  if (!row) return null;

  const parsed = profileSchema.safeParse(row.data);

  return {
    data: parsed.success ? parsed.data : emptyProfile(),
    resumeKey: row.resumeKey,
    resumeFilename: row.resumeFilename,
    parseMethod: row.parseMethod,
    confirmedAt: row.confirmedAt,
    updatedAt: row.updatedAt,
  };
}

/** Records a newly uploaded resume. A new resume means the profile needs checking again. */
export async function saveResume(
  db: Db,
  input: { resumeKey: string; resumeFilename: string; data?: Profile; parseMethod?: string },
  userId = DEFAULT_USER_ID,
): Promise<void> {
  const data = input.data ?? emptyProfile();
  const parseMethod = input.parseMethod ?? "none";
  const now = new Date();

  await db
    .insert(profile)
    .values({
      userId,
      data,
      parseMethod,
      resumeKey: input.resumeKey,
      resumeFilename: input.resumeFilename,
    })
    .onConflictDoUpdate({
      target: profile.userId,
      set: {
        data,
        parseMethod,
        resumeKey: input.resumeKey,
        resumeFilename: input.resumeFilename,
        confirmedAt: null,
        updatedAt: now,
      },
    });
}

export async function saveProfileData(
  db: Db,
  data: Profile,
  options: { confirm: boolean },
  userId = DEFAULT_USER_ID,
): Promise<void> {
  const now = new Date();

  await db
    .update(profile)
    .set({ data, updatedAt: now, ...(options.confirm ? { confirmedAt: now } : {}) })
    .where(eq(profile.userId, userId));
}
