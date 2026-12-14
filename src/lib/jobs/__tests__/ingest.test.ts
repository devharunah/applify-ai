import { readFileSync } from "node:fs";

import { eq } from "drizzle-orm";

import { createLocalDb } from "@/lib/db/local";
import { applications, jobMatches, jobs } from "@/lib/db/schema";

import { FIXTURE_COMPANIES } from "../companies";
import { ingestAll } from "../ingest";
import { jobCountsByCompany, seedCompanies } from "../repo";
import type { FeedFetcher } from "../types";

const fixtureFetcher: FeedFetcher = async (url) => {
  const company = FIXTURE_COMPANIES.find((candidate) => url.includes(`/${candidate.boardToken}`));
  if (!company) throw new Error("Feed answered 404");
  return JSON.parse(readFileSync(`fixtures/feeds/${company.boardToken}.json`, "utf8"));
};

describe("ingestAll", () => {
  it("lands jobs from all three sites in one table, with no duplicates on a second run", async () => {
    const db = await createLocalDb();
    await seedCompanies(db, FIXTURE_COMPANIES);
    await seedCompanies(db, FIXTURE_COMPANIES);

    const first = await ingestAll(db, fixtureFetcher);
    const second = await ingestAll(db, fixtureFetcher);

    expect(first).toEqual({ companies: 3, jobs: 8, removed: 0, failures: [] });
    expect(second).toEqual({ companies: 3, jobs: 8, removed: 0, failures: [] });
    expect(await db.$count(jobs)).toBe(8);
    expect((await jobCountsByCompany(db)).map((row) => [row.platform, row.jobs])).toEqual([
      ["ashby", 2],
      ["greenhouse", 3],
      ["lever", 3],
    ]);
  });

  it("keeps a job's score across refreshes, removes closed jobs, but never one with an application", async () => {
    const db = await createLocalDb();
    await seedCompanies(db, FIXTURE_COMPANIES);
    await ingestAll(db, fixtureFetcher);

    const [kept] = await db.select().from(jobs).where(eq(jobs.externalId, "1001"));
    await db
      .insert(jobMatches)
      .values({ userId: "user-a", jobId: kept?.id ?? "", filterResult: "pass", score: 88 });
    const [nurse] = await db.select().from(jobs).where(eq(jobs.externalId, "1002"));
    await db.insert(applications).values({ userId: "user-a", jobId: nurse?.id ?? "" });

    // The Greenhouse board now lists only job 1001: 1002 and 1003 have closed.
    const shrunk: FeedFetcher = async (url) => {
      const json = (await fixtureFetcher(url)) as { jobs?: { id: number }[] };
      return url.includes("example-gh")
        ? { jobs: json.jobs?.filter((job) => job.id === 1001) }
        : json;
    };
    const summary = await ingestAll(db, shrunk);

    expect(summary.removed).toBe(1);
    const left = await db.select().from(jobs).where(eq(jobs.platform, "greenhouse"));
    expect(left.map((job) => job.externalId).sort()).toEqual(["1001", "1002"]);
    const [match] = await db
      .select()
      .from(jobMatches)
      .where(eq(jobMatches.jobId, kept?.id ?? ""));
    expect(match?.score).toBe(88);
  });

  it("carries on when one feed is down and leaves that company's jobs alone", async () => {
    const db = await createLocalDb();
    await seedCompanies(db, FIXTURE_COMPANIES);
    await ingestAll(db, fixtureFetcher);

    const flaky: FeedFetcher = async (url) => {
      if (url.includes("example-lever")) throw new Error("Feed answered 503");
      return fixtureFetcher(url);
    };
    const summary = await ingestAll(db, flaky);

    expect(summary.failures).toEqual([{ company: "Example Lever Co", error: "Feed answered 503" }]);
    expect(await db.$count(jobs)).toBe(8);
  });
});
