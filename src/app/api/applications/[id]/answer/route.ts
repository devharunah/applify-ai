import { NextResponse } from "next/server";

import { answerParked } from "@/lib/apply/parked";
import { isUuid } from "@/lib/apply/repo";
import { signInFirst, userFromRequest } from "@/lib/auth/current-user";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Receives the user's answers to a parked application's open questions. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const viewer = await userFromRequest(request);
  if (!viewer) return signInFirst();
  const { id } = await params;
  if (!isUuid(id)) return new Response("Not found", { status: 404 });

  const form = await request.formData();
  const given: Record<string, string> = {};
  for (const [key, value] of form.entries()) {
    if (key.startsWith("answer:") && typeof value === "string") given[key.slice(7)] = value;
  }

  const outcome = await answerParked(await getDb(), id, given, viewer.id);

  const url = new URL(`/applications/${id}`, request.url);
  if (outcome.ok) url.searchParams.set("requeued", String(outcome.requeued));
  else url.searchParams.set("error", outcome.error);
  return NextResponse.redirect(url, 303);
}
