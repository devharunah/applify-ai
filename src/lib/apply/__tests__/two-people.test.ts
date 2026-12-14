import { readFileSync } from "node:fs";

import { eq } from "drizzle-orm";

import { deleteAllUserData } from "@/lib/account";
import type { Db } from "@/lib/db";
import { createLocalDb } from "@/lib/db/local";
import { applications } from "@/lib/db/schema";
import { FIXTURE_COMPANIES } from "@/lib/jobs/companies";
import { ingestAll } from "@/lib/jobs/ingest";
import { seedCompanies } from "@/lib/jobs/repo";
import type { FeedFetcher } from "@/lib/jobs/types";
import { filterCounts, runFilters, runFiltersForEveryone } from "@/lib/match/run-filters";
import { listRankedJobs, runScoring } from "@/lib/match/run-scoring";
import { getProfile, saveResume } from "@/lib/profile/repo";
import { getAnswers, saveQuestionnaire } from "@/lib/questions/repo";
import { parseResumeOffline } from "@/lib/resume/offline";
import { isPaused, setPaused } from "@/lib/settings";
import type { FileStore, StoredFile } from "@/lib/storage/types";

import {
  enqueueQualifying,
  planFromPage,
  prepareNext,
  recordResult,
  resumeKeyForFilling,
  statusCounts,
} from "../queue";
import { getApplication, listApplications } from "../repo";

/** Two made-up people sharing one database, as two group members share the deployed app. */
const ALEX = "user-alex";
const BEA = "user-bea";

const profile = parseResumeOffline(
  readFileSync("fixtures/sample-resume.txt", "utf8"),
  new Date("2026-12-14"),
);
const questions = JSON.parse(readFileSync("fixtures/forms/greenhouse-questions.json", "utf8"));

const fetcher: FeedFetcher = async (url) => {
  if (url.includes("questions=true")) return questions;
  const company = FIXTURE_COMPANIES.find((candidate) => url.includes(`/${candidate.boardToken}`));
  return JSON.parse(readFileSync(`fixtures/feeds/${company?.boardToken}.json`, "utf8"));
};

const answersFor = (extra: Record<string, string>) => ({
  work_countries: "Kenya, Uganda",
  needs_sponsorship: "no",
  work_mode: "Any",
  target_roles: "Software Engineer, Backend Engineer",
  notice_period: "One month",
  over_18: "yes",
  consent_privacy_notices: "yes",
  // Greenhouse only: its questions are planned without a browser.
  excluded_companies: "Example Lever Co, Example Ashby Co",
  daily_limit: "15",
  min_match_score: "0",
  ...extra,
});

function memoryStore(): FileStore & { files: Map<string, StoredFile> } {
  const files = new Map<string, StoredFile>();
  return {
    files,
    async put(key, data, contentType) {
      files.set(key, { data, contentType });
    },
    async get(key) {
      return files.get(key) ?? null;
    },
    async delete(key) {
      files.delete(key);
    },
  };
}

async function addPerson(db: Db, userId: string, extra: Record<string, string> = {}) {
  await saveQuestionnaire(db, answersFor(extra), userId);
  await saveResume(
    db,
    { resumeKey: `resumes/${userId}/cv.pdf`, resumeFilename: `${userId}.pdf`, data: profile },
    userId,
  );
  await runFilters(db, userId);
  await runScoring(db, null, 100, userId);
}

async function setUp(): Promise<Db> {
  const db = await createLocalDb();
  await seedCompanies(db, FIXTURE_COMPANIES);
  await ingestAll(db, fetcher);
  await addPerson(db, ALEX);
  // Bea also wants Lever jobs, so her filters differ from Alex's.
  await addPerson(db, BEA, { excluded_companies: "Example Ashby Co" });
  return db;
}

const now = new Date("2026-12-14T10:00:00Z");

const ownerOf = async (db: Db, applicationId: string) =>
  (
    await db
      .select({ userId: applications.userId })
      .from(applications)
      .where(eq(applications.id, applicationId))
  )[0]?.userId;

describe("two people in one app", () => {
  it("keeps profiles, answers and settings apart", async () => {
    const db = await setUp();
    await setPaused(db, true, ALEX);

    expect((await getProfile(db, ALEX))?.resumeFilename).toBe(`${ALEX}.pdf`);
    expect((await getProfile(db, BEA))?.resumeFilename).toBe(`${BEA}.pdf`);
    expect((await getAnswers(db, BEA))["excluded_companies"]).toBe("Example Ashby Co");
    expect(await isPaused(db, ALEX)).toBe(true);
    expect(await isPaused(db, BEA)).toBe(false);
    expect(await getProfile(db, "someone-else")).toBeNull();
  });

  it("filters and scores the shared job list for each person separately", async () => {
    const db = await setUp();

    const alex = await filterCounts(db, ALEX);
    const bea = await filterCounts(db, BEA);
    expect(alex["excluded_company"]).toBe(5);
    expect(bea["excluded_company"]).toBe(2);
    expect((await listRankedJobs(db, BEA)).length).toBeGreaterThan(
      (await listRankedJobs(db, ALEX)).length,
    );
    expect(await filterCounts(db, "someone-else")).toEqual({ unfiltered: 8 });
  });

  it("filters new jobs for everyone who has answered the questions", async () => {
    const db = await createLocalDb();
    await seedCompanies(db, FIXTURE_COMPANIES);
    await ingestAll(db, fetcher);
    await saveQuestionnaire(db, answersFor({}), ALEX);
    await saveQuestionnaire(db, answersFor({}), BEA);

    await runFiltersForEveryone(db, BEA);

    expect((await filterCounts(db, ALEX))["unfiltered"]).toBeUndefined();
    expect((await filterCounts(db, BEA))["unfiltered"]).toBeUndefined();
  });

  it("queues each person's matches in their own queue, and lets both apply to one job", async () => {
    const db = await setUp();

    const alex = await enqueueQualifying(db, ALEX);
    const bea = await enqueueQualifying(db, BEA);

    expect(alex.queued).toBeGreaterThan(0);
    // Bea did not exclude Lever, so she has more matches than Alex.
    expect(bea.queued).toBeGreaterThan(alex.queued);
    expect(await statusCounts(db, ALEX)).toEqual({ queued: alex.queued });
    expect(await statusCounts(db, BEA)).toEqual({ queued: bea.queued });
    expect((await listApplications(db, undefined, ALEX)).length).toBe(alex.queued);
    expect(await listApplications(db, undefined, "someone-else")).toEqual([]);
  });

  it("never shows one person's application to the other", async () => {
    const db = await setUp();
    await enqueueQualifying(db, ALEX);
    const [mine] = await listApplications(db, undefined, ALEX);

    expect(await getApplication(db, mine?.id ?? "", ALEX)).not.toBeNull();
    expect(await getApplication(db, mine?.id ?? "", BEA)).toBeNull();
  });

  it("skips a paused person and fills the other's queue", async () => {
    const db = await setUp();
    await enqueueQualifying(db, ALEX);
    await enqueueQualifying(db, BEA);
    await setPaused(db, true, ALEX);

    const next = await prepareNext(db, null, fetcher, now);

    if (next.kind !== "job") throw new Error(`expected a job, got ${JSON.stringify(next)}`);
    expect(await ownerOf(db, next.applicationId)).toBe(BEA);
    expect(next.resumeFilename).toBe(`${BEA}.pdf`);
  });

  it("counts the daily limit per person", async () => {
    const db = await createLocalDb();
    await seedCompanies(db, FIXTURE_COMPANIES);
    await ingestAll(db, fetcher);
    // Every job site, so each person has more matches than their limit of one a day.
    await addPerson(db, ALEX, { daily_limit: "1", excluded_companies: "" });
    await addPerson(db, BEA, { daily_limit: "1", excluded_companies: "" });
    await enqueueQualifying(db, ALEX);
    await enqueueQualifying(db, BEA);
    const store = memoryStore();

    const owners: (string | undefined)[] = [];
    for (let turn = 0; turn < 2; turn++) {
      const next = await prepareNext(db, null, fetcher, now);
      if (next.kind !== "job") throw new Error(`expected a job, got ${JSON.stringify(next)}`);
      owners.push(await ownerOf(db, next.applicationId));
      await recordResult(db, store, { applicationId: next.applicationId, outcome: "filled" }, now);
    }

    expect(owners.sort()).toEqual([ALEX, BEA]);
    expect((await statusCounts(db, ALEX))["queued"]).toBeGreaterThan(0);
    expect((await statusCounts(db, BEA))["queued"]).toBeGreaterThan(0);
    expect(await prepareNext(db, null, fetcher, now)).toEqual({
      kind: "idle",
      reason: "daily_limit",
    });
  });

  it("plans a form read off the page with its owner's answers, and files the screenshot under them", async () => {
    const db = await setUp();
    await enqueueQualifying(db, BEA);
    await db.update(applications).set({ status: "filling", updatedAt: now });
    const [held] = await listApplications(db, "filling", BEA);
    const store = memoryStore();

    const plan = await planFromPage(db, null, held?.id ?? "", [
      { id: "notice", label: "What is your notice period?", type: "text", required: true },
    ]);
    expect(plan).toMatchObject({ kind: "plan" });
    if (plan.kind === "plan") expect(plan.fields[0]?.value).toBe("One month");

    await recordResult(
      db,
      store,
      { applicationId: held?.id ?? "", outcome: "filled", screenshot: new Uint8Array([1, 2]) },
      now,
    );
    expect([...store.files.keys()]).toEqual([`screenshots/${BEA}/${held?.id}.png`]);
  });

  it("hands the worker only the resume of the application it is filling", async () => {
    const db = await setUp();
    await enqueueQualifying(db, ALEX);
    await enqueueQualifying(db, BEA);
    await setPaused(db, true, ALEX);

    const next = await prepareNext(db, null, fetcher, now);
    if (next.kind !== "job") throw new Error("expected a job");
    expect(await resumeKeyForFilling(db, next.applicationId)).toBe(`resumes/${BEA}/cv.pdf`);

    const [queued] = await listApplications(db, "queued", ALEX);
    expect(await resumeKeyForFilling(db, queued?.id ?? "")).toBeNull();
  });

  it("deleting one person's data leaves the other's alone", async () => {
    const db = await setUp();
    await enqueueQualifying(db, ALEX);
    const bea = await enqueueQualifying(db, BEA);
    const store = memoryStore();

    await deleteAllUserData(db, store, ALEX);

    expect(await getProfile(db, ALEX)).toBeNull();
    expect(await listApplications(db, undefined, ALEX)).toEqual([]);
    expect((await getProfile(db, BEA))?.resumeFilename).toBe(`${BEA}.pdf`);
    expect(await statusCounts(db, BEA)).toEqual({ queued: bea.queued });
    expect((await listRankedJobs(db, BEA)).length).toBeGreaterThan(0);
  });
});
