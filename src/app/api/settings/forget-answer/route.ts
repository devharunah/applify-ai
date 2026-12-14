import { NextResponse } from "next/server";

import { isUuid } from "@/lib/apply/repo";
import { signInFirst, userFromRequest } from "@/lib/auth/current-user";
import { getDb } from "@/lib/db";
import { deleteLaterAnswer } from "@/lib/questions/repo";

export const dynamic = "force-dynamic";

/** Removes one saved answer, so the app stops reusing it. */
export async function POST(request: Request) {
  if (!(await userFromRequest(request))) return signInFirst();
  const id = (await request.formData()).get("id");
  if (typeof id === "string" && isUuid(id)) await deleteLaterAnswer(await getDb(), id);
  return NextResponse.redirect(new URL("/settings", request.url), 303);
}
