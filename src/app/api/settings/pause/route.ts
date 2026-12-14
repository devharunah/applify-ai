import { NextResponse } from "next/server";

import { getDb } from "@/lib/db";
import { setPaused } from "@/lib/settings";

export const dynamic = "force-dynamic";

/** Pauses or resumes applying. */
export async function POST(request: Request) {
  const form = await request.formData();
  await setPaused(await getDb(), form.get("paused") === "yes");
  return NextResponse.redirect(new URL("/settings", request.url), 303);
}
