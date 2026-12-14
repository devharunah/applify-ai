import { NextResponse } from "next/server";

import { deleteAccount, deleteAllUserData } from "@/lib/account";
import { signInFirst, userFromRequest } from "@/lib/auth/current-user";
import { getDb } from "@/lib/db";
import { getFileStore } from "@/lib/storage";

export const dynamic = "force-dynamic";

/** Deletes everything held about the user, and the account if asked. The form must carry the word DELETE. */
export async function POST(request: Request) {
  const viewer = await userFromRequest(request);
  if (!viewer) return signInFirst();
  const form = await request.formData();
  const url = new URL("/settings", request.url);

  if (form.get("confirm") !== "DELETE") {
    url.searchParams.set("error", "Type DELETE in capitals to confirm.");
    return NextResponse.redirect(url, 303);
  }

  if (form.get("account") === "yes") {
    await deleteAccount(await getDb(), await getFileStore(), viewer.id);
    return NextResponse.redirect(new URL("/login", request.url), 303);
  }

  await deleteAllUserData(await getDb(), await getFileStore(), viewer.id);
  url.searchParams.set("deleted", "1");
  return NextResponse.redirect(url, 303);
}
