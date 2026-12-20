import { NextResponse } from "next/server";

import { signInFirst, userFromRequest } from "@/lib/auth/current-user";
import { getDb } from "@/lib/db";
import { refreshMessage, trackJobsButton } from "@/lib/jobs-steps";
import { checkSome, collectNames, searchTerms } from "@/lib/jobs/discover";
import { getFeedSetup } from "@/lib/jobs/feeds";
import { ingestAll } from "@/lib/jobs/ingest";
import { seedCompanies } from "@/lib/jobs/repo";
import { runFiltersForEveryone } from "@/lib/match/run-filters";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Pulls the latest jobs from every active company board. */
export async function POST(request: Request) {
  const viewer = await userFromRequest(request);
  if (!viewer) return signInFirst();
  const db = await getDb();
  const { fetcher, companies, discover } = await getFeedSetup();

  const { summary } = await trackJobsButton(
    db,
    viewer.id,
    "refresh",
    "Reading company job boards…",
    async () => {
      await seedCompanies(db, companies);
      // New companies first, so their jobs are read in this same refresh.
      if (discover) {
        await collectNames(db, fetcher, await searchTerms(db));
        await checkSome(db, fetcher);
      }
      const summary = await ingestAll(db, fetcher);
      const counts = await runFiltersForEveryone(db, viewer.id);
      return { summary, passed: counts["pass"] ?? 0 };
    },
    ({ summary, passed }) => refreshMessage(summary, passed),
  );

  const url = new URL("/jobs", request.url);
  url.searchParams.set("refreshed", String(summary.jobs));
  if (summary.failures.length > 0) url.searchParams.set("failed", String(summary.failures.length));

  return NextResponse.redirect(url, 303);
}
