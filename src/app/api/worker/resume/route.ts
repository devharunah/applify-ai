import { refuseWorker } from "@/lib/auth/worker";
import { getDb } from "@/lib/db";
import { getProfile } from "@/lib/profile/repo";
import { getFileStore } from "@/lib/storage";

export const dynamic = "force-dynamic";

/** The resume file, for the worker to attach to forms. */
export async function GET(request: Request) {
  const refused = refuseWorker(request);
  if (refused) return refused;

  const stored = await getProfile(await getDb());
  const file = stored?.resumeKey ? await (await getFileStore()).get(stored.resumeKey) : null;
  if (!file) return Response.json({ error: "No resume uploaded." }, { status: 404 });

  return new Response(file.data as BodyInit, {
    headers: { "content-type": file.contentType, "cache-control": "no-store" },
  });
}
