import { NextResponse } from "next/server";

import { signInFirst, userFromRequest } from "@/lib/auth/current-user";
import { getDb } from "@/lib/db";
import { setSendForReal } from "@/lib/settings";

export const dynamic = "force-dynamic";

/** Turns sending applications to employers on or off, for the signed-in person only. */
export async function POST(request: Request) {
  const viewer = await userFromRequest(request);
  if (!viewer) return signInFirst();
  const form = await request.formData();
  await setSendForReal(await getDb(), form.get("send") === "yes", viewer.id);
  return NextResponse.redirect(new URL("/settings", request.url), 303);
}
