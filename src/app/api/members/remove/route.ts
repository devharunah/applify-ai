import { NextResponse } from "next/server";

import { signInFirst, userFromRequest } from "@/lib/auth/current-user";
import { isAdmin, removeInvite } from "@/lib/auth/members";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Admins only: withdraws an unused invite. An account that already exists is untouched. */
export async function POST(request: Request) {
  const viewer = await userFromRequest(request);
  if (!viewer) return signInFirst();
  const db = await getDb();
  if (!(await isAdmin(db, viewer.id))) {
    return Response.json({ error: "Only an admin can change invites." }, { status: 403 });
  }

  await removeInvite(db, String((await request.formData()).get("id") ?? ""));
  return NextResponse.redirect(new URL("/members", request.url), 303);
}
