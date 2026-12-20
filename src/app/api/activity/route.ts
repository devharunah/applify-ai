import { isBusy, listActivity } from "@/lib/activity";
import { signInFirst, userFromRequest } from "@/lib/auth/current-user";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

/** The signed-in person's activity and the shared steps, for the live timeline. */
export async function GET(request: Request) {
  const viewer = await userFromRequest(request);
  if (!viewer) return signInFirst();
  const db = await getDb();
  const [entries, busy] = await Promise.all([listActivity(db, viewer.id), isBusy(db, viewer.id)]);
  return Response.json({ entries, busy }, { headers: { "cache-control": "no-store" } });
}
