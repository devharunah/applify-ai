import { NextResponse } from "next/server";

import { enqueueQualifying } from "@/lib/apply/queue";
import { signInFirst, userFromRequest } from "@/lib/auth/current-user";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Queues every qualifying job for the worker. */
export async function POST(request: Request) {
  const viewer = await userFromRequest(request);
  if (!viewer) return signInFirst();
  const result = await enqueueQualifying(await getDb(), viewer.id);

  const url = new URL("/jobs", request.url);
  if (result.blocked) url.searchParams.set("queueBlocked", result.blocked);
  else url.searchParams.set("queued", String(result.queued));

  return NextResponse.redirect(url, 303);
}
