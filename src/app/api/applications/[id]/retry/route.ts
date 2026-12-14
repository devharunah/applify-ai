import { NextResponse } from "next/server";

import { retryApplication } from "@/lib/apply/parked";
import { isUuid } from "@/lib/apply/repo";
import { signInFirst, userFromRequest } from "@/lib/auth/current-user";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Puts a parked or failed application back in the queue. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await userFromRequest(request))) return signInFirst();
  const { id } = await params;
  if (!isUuid(id) || !(await retryApplication(await getDb(), id)))
    return new Response("Not found", { status: 404 });

  const url = new URL(`/applications/${id}`, request.url);
  url.searchParams.set("requeued", "1");
  return NextResponse.redirect(url, 303);
}
