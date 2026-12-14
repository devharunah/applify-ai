import { resumeKeyForFilling } from "@/lib/apply/queue";
import { isUuid } from "@/lib/apply/repo";
import { refuseWorker } from "@/lib/auth/worker";
import { getDb } from "@/lib/db";
import { getFileStore } from "@/lib/storage";

export const dynamic = "force-dynamic";

/**
 * The resume to attach to the form the worker holds: `?application=<id>` must name an
 * application being filled right now, and the file is that application's owner's.
 */
export async function GET(request: Request) {
  const refused = refuseWorker(request);
  if (refused) return refused;

  const id = new URL(request.url).searchParams.get("application") ?? "";
  const key = isUuid(id) ? await resumeKeyForFilling(await getDb(), id) : null;
  const file = key ? await (await getFileStore()).get(key) : null;
  if (!file) return Response.json({ error: "No resume for that application." }, { status: 404 });

  return new Response(file.data as BodyInit, {
    headers: { "content-type": file.contentType, "cache-control": "no-store" },
  });
}
