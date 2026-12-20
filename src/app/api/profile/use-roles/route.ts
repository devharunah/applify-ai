import { NextResponse } from "next/server";

import { signInFirst, userFromRequest } from "@/lib/auth/current-user";
import { getDb } from "@/lib/db";
import { runFilters } from "@/lib/match/run-filters";
import { getProfile } from "@/lib/profile/repo";
import { setTargetRoles } from "@/lib/questions/repo";

export const dynamic = "force-dynamic";

/** Makes the roles the AI suggested from the resume the job titles to search for. */
export async function POST(request: Request) {
  const viewer = await userFromRequest(request);
  if (!viewer) return signInFirst();
  const db = await getDb();
  const current = await getProfile(db, viewer.id);
  // Only the titles suggested for this person's own resume may be used here.
  const roles = current?.refinement?.suggestedRoles.map((role) => role.title) ?? [];

  if ((await setTargetRoles(db, roles, viewer.id)) === "") {
    return NextResponse.redirect(new URL("/profile", request.url), 303);
  }
  // The title filter depends on these roles, so it runs again at once.
  await runFilters(db, viewer.id);
  return NextResponse.redirect(new URL("/profile?roles=1", request.url), 303);
}
