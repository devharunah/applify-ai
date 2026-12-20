import { markStep } from "@/lib/activity";
import { signInFirst, userFromRequest } from "@/lib/auth/current-user";
import { getDb } from "@/lib/db";
import { dispatchConfigured, startHostedWorker } from "@/lib/github-dispatch";

export const dynamic = "force-dynamic";

/** Starts the hosted worker now, so queued forms are filled without waiting for the schedule. */
export async function POST(request: Request) {
  const viewer = await userFromRequest(request);
  if (!viewer) return signInFirst();
  const db = await getDb();
  const where = { userId: viewer.id, runId: `worker-${Date.now().toString(36)}`, step: "worker" };

  if (!dispatchConfigured()) {
    await markStep(
      db,
      where,
      "done",
      "Queued forms are filled at the next half hour, when the worker runs.",
    );
    return Response.json({ started: false });
  }
  const started = await startHostedWorker();
  await markStep(
    db,
    where,
    started ? "done" : "failed",
    started
      ? "Started the worker. Forms appear here as they are filled, in a minute or two."
      : "Could not start the worker now. It runs at the next half hour anyway.",
  );
  return Response.json({ started });
}
