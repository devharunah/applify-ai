import type { FeedFetcher, NormalizedJob, Platform } from "../types";
import { ashbyFeedUrl, parseAshby } from "./ashby";
import { greenhouseFeedUrl, parseGreenhouse } from "./greenhouse";
import { leverFeedUrl, parseLever } from "./lever";

const SOURCES: Record<
  Platform,
  { url: (token: string) => string; parse: (json: unknown) => NormalizedJob[] }
> = {
  greenhouse: { url: greenhouseFeedUrl, parse: parseGreenhouse },
  lever: { url: leverFeedUrl, parse: parseLever },
  ashby: { url: ashbyFeedUrl, parse: parseAshby },
};

export const feedUrl = (platform: Platform, token: string) => SOURCES[platform].url(token);

export async function fetchCompanyJobs(
  company: { platform: Platform; boardToken: string },
  fetcher: FeedFetcher,
): Promise<NormalizedJob[]> {
  const source = SOURCES[company.platform];
  const jobs = source.parse(await fetcher(source.url(company.boardToken)));

  // A feed can list one posting twice (for example once per office); keep the first.
  const seen = new Set<string>();
  return jobs.filter((job) => !seen.has(job.externalId) && Boolean(seen.add(job.externalId)));
}

/** Reads public feeds over the network. These endpoints need no key. */
export const networkFetcher: FeedFetcher = async (url) => {
  const response = await fetch(url, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(45_000),
  });
  if (!response.ok) throw new Error(`Feed answered ${response.status}`);
  return response.json();
};
