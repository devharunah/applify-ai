import { getAi } from "@/lib/ai";
import { prepareNext } from "@/lib/apply/queue";
import { refuseWorker } from "@/lib/auth/worker";
import { getDb } from "@/lib/db";
import { getFeedSetup } from "@/lib/jobs/feeds";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** The worker asks for its next form. The answer is a fully planned job, or a reason to stop. */
export async function POST(request: Request) {
  const refused = refuseWorker(request);
  if (refused) return refused;

  const { fetcher } = await getFeedSetup();
  return Response.json(await prepareNext(await getDb(), await getAi(), fetcher));
}
