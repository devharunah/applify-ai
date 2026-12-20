import { getAi } from "@/lib/ai";
import { refuseWorker } from "@/lib/auth/worker";
import { getDb } from "@/lib/db";
import { getFeedSetup } from "@/lib/jobs/feeds";
import { isPipelineStep, newRunId, peopleWithProfiles, runStep } from "@/lib/pipeline";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * The scheduled run (`apply.yml`), one step per call, for everyone with a resume. The answer
 * names no person: the job prints it to a public log.
 */
export async function POST(request: Request) {
  const refused = refuseWorker(request);
  if (refused) return refused;

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const step = isPipelineStep(body["step"]) ? body["step"] : "discover";
  const runId =
    typeof body["runId"] === "string" && /^run-[\w-]{4,60}$/.test(body["runId"])
      ? body["runId"]
      : newRunId();
  const round = Number.isInteger(body["round"])
    ? Math.max(0, Math.min(Number(body["round"]), 10))
    : 0;

  const [db, ai, setup] = await Promise.all([getDb(), getAi(), getFeedSetup()]);
  const result = await runStep(
    db,
    { ai, ...setup },
    {
      runId,
      step,
      round,
      userIds: await peopleWithProfiles(db),
      ownerId: null,
    },
  );
  return Response.json({ runId, ...result });
}
