import { NextResponse } from "next/server";

import { signInFirst, userFromRequest } from "@/lib/auth/current-user";
import { addInvite, isAdmin } from "@/lib/auth/members";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

const MESSAGES = {
  invited: null,
  already_invited: "That email is already invited.",
  already_member: "That person already has an account.",
  bad_email: "That does not look like an email address.",
} as const;

/** Admins only: lets one more email create an account. */
export async function POST(request: Request) {
  const viewer = await userFromRequest(request);
  if (!viewer) return signInFirst();
  const db = await getDb();
  if (!(await isAdmin(db, viewer.id))) {
    return Response.json({ error: "Only an admin can invite people." }, { status: 403 });
  }

  const email = String((await request.formData()).get("email") ?? "");
  const result = await addInvite(db, email, viewer.id);
  const url = new URL("/members", request.url);
  const problem = MESSAGES[result];
  if (problem) url.searchParams.set("error", problem);
  else url.searchParams.set("invited", "1");
  return NextResponse.redirect(url, 303);
}
