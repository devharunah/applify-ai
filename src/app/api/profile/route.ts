import { NextResponse } from "next/server";

import { signInFirst, userFromRequest } from "@/lib/auth/current-user";
import { getDb } from "@/lib/db";
import { clearScores } from "@/lib/match/run-scoring";
import { profileFromForm } from "@/lib/profile/form";
import { getProfile, saveProfileData } from "@/lib/profile/repo";

export const dynamic = "force-dynamic";

/** Saves the reviewed profile and marks it as confirmed by its owner. */
export async function POST(request: Request) {
  const viewer = await userFromRequest(request);
  if (!viewer) return signInFirst();
  const db = await getDb();

  if (!(await getProfile(db, viewer.id))) {
    return NextResponse.redirect(new URL("/resume", request.url), 303);
  }

  await saveProfileData(
    db,
    profileFromForm(await request.formData()),
    { confirm: true },
    viewer.id,
  );
  // Scores describe the old profile, so they go; the next scoring run redoes them.
  await clearScores(db, viewer.id);

  return NextResponse.redirect(new URL("/profile?saved=1", request.url), 303);
}
