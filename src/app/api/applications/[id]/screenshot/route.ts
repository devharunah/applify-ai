import { getApplication, isUuid } from "@/lib/apply/repo";
import { signInFirst, userFromRequest } from "@/lib/auth/current-user";
import { getDb } from "@/lib/db";
import { getFileStore } from "@/lib/storage";

export const dynamic = "force-dynamic";

/** The screenshot of one filled form, for the person who owns it and nobody else. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const viewer = await userFromRequest(request);
  if (!viewer) return signInFirst();
  const { id } = await params;
  const application = isUuid(id) ? await getApplication(await getDb(), id, viewer.id) : null;
  const file = application?.screenshotKey
    ? await (await getFileStore()).get(application.screenshotKey)
    : null;
  if (!file) return new Response("Not found", { status: 404 });

  return new Response(file.data as BodyInit, {
    headers: {
      "content-type": "image/png",
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
