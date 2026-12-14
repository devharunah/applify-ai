import { NextResponse } from "next/server";

import { deleteAllUserData } from "@/lib/account";
import { signInFirst, userFromRequest } from "@/lib/auth/current-user";
import { getDb } from "@/lib/db";
import { getFileStore } from "@/lib/storage";

export const dynamic = "force-dynamic";

/** Deletes everything held about the user. The form must carry the word DELETE. */
export async function POST(request: Request) {
  if (!(await userFromRequest(request))) return signInFirst();
  const form = await request.formData();
  const url = new URL("/settings", request.url);

  if (form.get("confirm") !== "DELETE") {
    url.searchParams.set("error", "Type DELETE in capitals to confirm.");
    return NextResponse.redirect(url, 303);
  }

  await deleteAllUserData(await getDb(), await getFileStore());
  url.searchParams.set("deleted", "1");
  return NextResponse.redirect(url, 303);
}
