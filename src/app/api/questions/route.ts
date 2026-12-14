import { NextResponse } from "next/server";

import { signInFirst, userFromRequest } from "@/lib/auth/current-user";
import { getDb } from "@/lib/db";
import { runFilters } from "@/lib/match/run-filters";
import { saveQuestionnaire } from "@/lib/questions/repo";
import { validateQuestionnaire } from "@/lib/questions/validate";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const viewer = await userFromRequest(request);
  if (!viewer) return signInFirst();
  const form = await request.formData();
  const input: Record<string, string> = {};
  for (const [key, value] of form.entries()) {
    if (typeof value === "string") input[key] = value;
  }

  const { answers, errors } = validateQuestionnaire(input);

  // Save what is valid either way, so nothing typed is lost; then report what is missing.
  const db = await getDb();
  await saveQuestionnaire(db, answers, viewer.id);
  // New answers can change which jobs qualify.
  await runFilters(db, viewer.id);

  const url = new URL("/questions", request.url);
  const problems = Object.keys(errors);
  if (problems.length > 0) url.searchParams.set("missing", problems.join(","));
  else url.searchParams.set("saved", "1");

  return NextResponse.redirect(url, 303);
}
