import { eq } from "drizzle-orm";

import type { Db } from "@/lib/db";
import { profile } from "@/lib/db/schema";

import type { Refinement } from "@/lib/resume/refine";

import { type Profile, emptyProfile, profileSchema } from "./schema";

export interface StoredProfile {
  data: Profile;
  resumeKey: string | null;
  resumeFilename: string | null;
  confirmedAt: Date | null;
  parseMethod: string | null;
  /** Present when the AI tidied the profile up. */
  refinement: Refinement | null;
  updatedAt: Date;
}

function readRefinement(value: unknown): Refinement | null {
  if (!value || typeof value !== "object") return null;
  const candidate = value as Partial<Refinement>;
  return Array.isArray(candidate.skillGroups) && Array.isArray(candidate.suggestedRoles)
    ? {
        skillGroups: candidate.skillGroups,
        suggestedRoles: candidate.suggestedRoles,
        droppedSkills: Number(candidate.droppedSkills ?? 0),
      }
    : null;
}

export async function getProfile(db: Db, userId: string): Promise<StoredProfile | null> {
  const [row] = await db.select().from(profile).where(eq(profile.userId, userId)).limit(1);
  if (!row) return null;

  const parsed = profileSchema.safeParse(row.data);

  return {
    data: parsed.success ? parsed.data : emptyProfile(),
    resumeKey: row.resumeKey,
    resumeFilename: row.resumeFilename,
    parseMethod: row.parseMethod,
    refinement: readRefinement(row.refinement),
    confirmedAt: row.confirmedAt,
    updatedAt: row.updatedAt,
  };
}

/** Records a newly uploaded resume. A new resume means the profile needs checking again. */
export async function saveResume(
  db: Db,
  input: {
    resumeKey: string;
    resumeFilename: string;
    data?: Profile;
    parseMethod?: string;
    /** The reading before the tidy-up, when there was one. */
    rawData?: Profile;
    refinement?: Refinement;
  },
  userId: string,
): Promise<void> {
  const data = input.data ?? emptyProfile();
  const rawData = input.rawData ?? null;
  const refinement = input.refinement ?? null;
  const parseMethod = input.parseMethod ?? "none";
  const now = new Date();

  await db
    .insert(profile)
    .values({
      userId,
      data,
      rawData,
      refinement,
      parseMethod,
      resumeKey: input.resumeKey,
      resumeFilename: input.resumeFilename,
    })
    .onConflictDoUpdate({
      target: profile.userId,
      set: {
        data,
        rawData,
        refinement,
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
  userId: string,
): Promise<void> {
  const now = new Date();

  await db
    .update(profile)
    .set({ data, updatedAt: now, ...(options.confirm ? { confirmedAt: now } : {}) })
    .where(eq(profile.userId, userId));
}
