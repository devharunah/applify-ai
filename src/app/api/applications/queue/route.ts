import { NextResponse } from "next/server";

import { enqueueQualifying } from "@/lib/apply/queue";
import { signInFirst, userFromRequest } from "@/lib/auth/current-user";
import { getDb } from "@/lib/db";
import { queueMessage, trackJobsButton } from "@/lib/jobs-steps";

export const dynamic = "force-dynamic";

/** Queues every qualifying job for the worker. */
export async function POST(request: Request) {
  const viewer = await userFromRequest(request);
  if (!viewer) return signInFirst();
  const db = await getDb();
  const result = await trackJobsButton(
    db,
    viewer.id,
    "queue",
    "Queueing the best matches…",
    () => enqueueQualifying(db, viewer.id),
    queueMessage,
  );

  const url = new URL("/jobs", request.url);
  if (result.blocked) url.searchParams.set("queueBlocked", result.blocked);
  else url.searchParams.set("queued", String(result.queued));

  return NextResponse.redirect(url, 303);
}
