import { FIXTURE_COMPANIES, SEED_COMPANIES } from "./companies";
import { networkFetcher } from "./sources";
import type { CompanyRef, FeedFetcher } from "./types";

/**
 * Where job feeds come from. `JOB_FEEDS=fixtures` (set by the browser tests) reads the made-up
 * boards in fixtures/feeds so tests never depend on the network or on real companies.
 */
export async function getFeedSetup(): Promise<{
  fetcher: FeedFetcher;
  companies: CompanyRef[];
  /** Whether to look for new companies on remote job boards. Never with the made-up feeds. */
  discover: boolean;
}> {
  if (process.env["JOB_FEEDS"] !== "fixtures") {
    return { fetcher: networkFetcher, companies: SEED_COMPANIES, discover: true };
  }

  const { readFile } = await import("node:fs/promises");
  const fetcher: FeedFetcher = async (url) => {
    // The practice form's question list stands in for every fixture job's questions.
    // Job 1003 also asks about security clearance, to exercise parking.
    if (url.includes("questions=true")) {
      const name = url.includes("/jobs/1003?")
        ? "greenhouse-questions-clearance"
        : "greenhouse-questions";
      return JSON.parse(await readFile(`fixtures/forms/${name}.json`, "utf8"));
    }
    const company = FIXTURE_COMPANIES.find((candidate) => url.includes(`/${candidate.boardToken}`));
    if (!company) throw new Error("Feed answered 404");
    return JSON.parse(await readFile(`fixtures/feeds/${company.boardToken}.json`, "utf8"));
  };

  return { fetcher, companies: FIXTURE_COMPANIES, discover: false };
}
