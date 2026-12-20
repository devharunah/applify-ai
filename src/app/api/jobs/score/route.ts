import { NextResponse } from "next/server";

import { getAi } from "@/lib/ai";
import { signInFirst, userFromRequest } from "@/lib/auth/current-user";
import { getDb } from "@/lib/db";
import { scoreMessage, trackJobsButton } from "@/lib/jobs-steps";
import { runScoring } from "@/lib/match/run-scoring";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** AI calls cost money and time, so each press scores one batch. Rule-based scoring is free. */
const AI_BATCH = 40;
const OFFLINE_BATCH = 5000;

export async function POST(request: Request) {
  const viewer = await userFromRequest(request);
  if (!viewer) return signInFirst();
  const ai = await getAi();
  const db = await getDb();
  const summary = await trackJobsButton(
    db,
    viewer.id,
    "score",
    "Scoring how well jobs fit you…",
    () => runScoring(db, ai, ai ? AI_BATCH : OFFLINE_BATCH, viewer.id),
    scoreMessage,
  );

  const url = new URL("/jobs", request.url);
  if (summary.blocked) url.searchParams.set("blocked", summary.blocked);
  else url.searchParams.set("scored", String(summary.scored));
  if (summary.failed > 0) url.searchParams.set("scoreFailed", String(summary.failed));

  return NextResponse.redirect(url, 303);
}
