import type { Db } from "@/lib/db";

import { listActiveCompanies, replaceCompanyJobs } from "./repo";
import { fetchCompanyJobs } from "./sources";
import type { FeedFetcher } from "./types";

export interface IngestSummary {
  companies: number;
  jobs: number;
  removed: number;
  /** Companies whose feed could not be read this time. Their stored jobs are left alone. */
  failures: { company: string; error: string }[];
}

/** Refreshes every active company's jobs, a few feeds at a time. One bad feed never stops the rest. */
export async function ingestAll(
  db: Db,
  fetcher: FeedFetcher,
  concurrency = 4,
): Promise<IngestSummary> {
  const queue = await listActiveCompanies(db);
  const summary: IngestSummary = { companies: queue.length, jobs: 0, removed: 0, failures: [] };

  async function worker() {
    for (let company = queue.shift(); company; company = queue.shift()) {
      try {
        const incoming = await fetchCompanyJobs(company, fetcher);
        const result = await replaceCompanyJobs(db, company.id, incoming);
        summary.jobs += result.stored;
        summary.removed += result.removed;
      } catch (error) {
        summary.failures.push({
          company: company.name,
          error: error instanceof Error ? error.message.slice(0, 200) : "Unknown error",
        });
      }
    }
  }

  await Promise.all(Array.from({ length: concurrency }, worker));
  return summary;
}
