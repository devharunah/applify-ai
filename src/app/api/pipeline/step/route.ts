import { getAi } from "@/lib/ai";
import { signInFirst, userFromRequest } from "@/lib/auth/current-user";
import { getDb } from "@/lib/db";
import { getFeedSetup } from "@/lib/jobs/feeds";
import { isPipelineStep, newRunId, runStep } from "@/lib/pipeline";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Run now, one step per call: the Activity page calls again with `next` until it is null.
 * Only the signed-in person's jobs are filtered, scored and queued.
 */
export async function POST(request: Request) {
  const viewer = await userFromRequest(request);
  if (!viewer) return signInFirst();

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
  try {
    const result = await runStep(
      db,
      { ai, ...setup },
      {
        runId,
        step,
        round,
        userIds: [viewer.id],
        ownerId: viewer.id,
      },
    );
    return Response.json({ runId, ...result });
  } catch (error) {
    console.error("Run step failed", error instanceof Error ? error.message : error);
    return Response.json(
      { runId, error: "That step failed. Try again in a minute." },
      { status: 500 },
    );
  }
}
