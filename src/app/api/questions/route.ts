import { NextResponse } from "next/server";

import { getDb } from "@/lib/db";
import { saveQuestionnaire } from "@/lib/questions/repo";
import { validateQuestionnaire } from "@/lib/questions/validate";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const form = await request.formData();
  const input: Record<string, string> = {};
  for (const [key, value] of form.entries()) {
    if (typeof value === "string") input[key] = value;
  }

  const { answers, errors } = validateQuestionnaire(input);

  // Save what is valid either way, so nothing typed is lost; then report what is missing.
  await saveQuestionnaire(await getDb(), answers);

  const url = new URL("/questions", request.url);
  const problems = Object.keys(errors);
  if (problems.length > 0) url.searchParams.set("missing", problems.join(","));
  else url.searchParams.set("saved", "1");

  return NextResponse.redirect(url, 303);
}
