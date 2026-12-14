export type Platform = "greenhouse" | "lever" | "ashby";

export interface CompanyRef {
  platform: Platform;
  boardToken: string;
  name: string;
}

/** One job in the common shape every source is converted to. */
export interface NormalizedJob {
  platform: Platform;
  externalId: string;
  title: string;
  location: string | null;
  remote: boolean;
  description: string;
  payMin: number | null;
  payMax: number | null;
  payCurrency: string | null;
  applyUrl: string;
}

/** Fetches a feed URL and returns its parsed JSON. Swapped for fixtures in tests. */
export type FeedFetcher = (url: string) => Promise<unknown>;
