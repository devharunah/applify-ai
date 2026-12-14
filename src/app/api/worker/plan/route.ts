import { z } from "zod";

import { getAi } from "@/lib/ai";
import { planFromPage } from "@/lib/apply/queue";
import { refuseWorker } from "@/lib/auth/worker";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const bodySchema = z.object({
  applicationId: z.uuid(),
  fields: z
    .array(
      z.object({
        id: z.string().min(1).max(300),
        label: z.string().min(1).max(2000),
        type: z.enum([
          "text",
          "textarea",
          "select",
          "multiselect",
          "checkbox",
          "file",
          "autocomplete",
        ]),
        required: z.boolean(),
        options: z.array(z.string().max(500)).max(500).optional(),
      }),
    )
    .max(200),
});

/** The worker sends the questions it read off a page and gets back what to type, or "parked". */
export async function POST(request: Request) {
  const refused = refuseWorker(request);
  if (refused) return refused;

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Bad field list." }, { status: 400 });

  const fields = parsed.data.fields.map(({ options, ...field }) => ({
    ...field,
    ...(options ? { options } : {}),
  }));
  const plan = await planFromPage(await getDb(), await getAi(), parsed.data.applicationId, fields);

  return plan.kind === "refused"
    ? Response.json({ error: "That application is not being filled." }, { status: 409 })
    : Response.json(plan);
}
