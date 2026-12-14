import { z } from "zod";

import { recordResult } from "@/lib/apply/queue";
import { refuseWorker } from "@/lib/auth/worker";
import { getDb } from "@/lib/db";
import { getFileStore } from "@/lib/storage";

export const dynamic = "force-dynamic";

const resultSchema = z.object({
  applicationId: z.uuid(),
  outcome: z.enum(["filled", "submitted", "parked", "failed"]),
  parkReason: z.string().max(100).optional(),
  detail: z.string().max(1000).optional(),
});

const MAX_SCREENSHOT_BYTES = 8 * 1024 * 1024;

/** The worker reports what happened with one form, with a screenshot of the filled page. */
export async function POST(request: Request) {
  const refused = refuseWorker(request);
  if (refused) return refused;

  const form = await request.formData();
  const parsed = resultSchema.safeParse({
    applicationId: form.get("applicationId"),
    outcome: form.get("outcome"),
    parkReason: form.get("parkReason") ?? undefined,
    detail: form.get("detail") ?? undefined,
  });
  if (!parsed.success) return Response.json({ error: "Bad result." }, { status: 400 });

  const file = form.get("screenshot");
  const screenshot =
    file instanceof File && file.size <= MAX_SCREENSHOT_BYTES
      ? new Uint8Array(await file.arrayBuffer())
      : undefined;
  const isPng =
    screenshot &&
    screenshot[0] === 0x89 &&
    screenshot[1] === 0x50 &&
    screenshot[2] === 0x4e &&
    screenshot[3] === 0x47;

  const { parkReason, detail, ...rest } = parsed.data;
  const recorded = await recordResult(await getDb(), await getFileStore(), {
    ...rest,
    ...(parkReason ? { parkReason } : {}),
    ...(detail ? { detail } : {}),
    ...(screenshot && isPng ? { screenshot } : {}),
  });

  return recorded
    ? Response.json({ ok: true })
    : Response.json({ error: "That application is not being filled." }, { status: 409 });
}
