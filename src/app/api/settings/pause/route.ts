import { NextResponse } from "next/server";

import { signInFirst, userFromRequest } from "@/lib/auth/current-user";
import { getDb } from "@/lib/db";
import { setPaused } from "@/lib/settings";

export const dynamic = "force-dynamic";

/** Pauses or resumes applying. */
export async function POST(request: Request) {
  const viewer = await userFromRequest(request);
  if (!viewer) return signInFirst();
  const form = await request.formData();
  await setPaused(await getDb(), form.get("paused") === "yes", viewer.id);
  return NextResponse.redirect(new URL("/settings", request.url), 303);
}
