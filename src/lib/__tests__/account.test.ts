import { readFileSync } from "node:fs";

import { deleteAllUserData } from "@/lib/account";
import { enqueueQualifying, prepareNext, recordResult } from "@/lib/apply/queue";
import { createLocalDb } from "@/lib/db/local";
import {
  answers,
  applicationAnswers,
  applications,
  jobMatches,
  jobs,
  profile as profileTable,
} from "@/lib/db/schema";
import { FIXTURE_COMPANIES } from "@/lib/jobs/companies";
import { ingestAll } from "@/lib/jobs/ingest";
import { seedCompanies } from "@/lib/jobs/repo";
import type { FeedFetcher } from "@/lib/jobs/types";
import { runFilters } from "@/lib/match/run-filters";
import { runScoring } from "@/lib/match/run-scoring";
import { saveResume } from "@/lib/profile/repo";
import { saveQuestionnaire } from "@/lib/questions/repo";
import { parseResumeOffline } from "@/lib/resume/offline";
import { isPaused, realSubmitEnabled, setPaused } from "@/lib/settings";
import type { FileStore, StoredFile } from "@/lib/storage/types";

/** The made-up signed-in person these tests act as. */
const USER = "user-a";

const profile = parseResumeOffline(
  readFileSync("fixtures/sample-resume.txt", "utf8"),
  new Date("2026-12-14"),
);

const fetcher: FeedFetcher = async (url) => {
  if (url.includes("questions=true"))
    return JSON.parse(readFileSync("fixtures/forms/greenhouse-questions.json", "utf8"));
  const company = FIXTURE_COMPANIES.find((candidate) => url.includes(`/${candidate.boardToken}`));
  return JSON.parse(readFileSync(`fixtures/feeds/${company?.boardToken}.json`, "utf8"));
};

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

const now = new Date("2026-12-14T10:00:00Z");
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);

async function setUp() {
  const db = await createLocalDb();
  const store = memoryStore();
  await seedCompanies(db, FIXTURE_COMPANIES);
  await ingestAll(db, fetcher);
  await saveQuestionnaire(
    db,
    {
      work_countries: "Kenya, Uganda",
      needs_sponsorship: "no",
      work_mode: "Any",
      target_roles: "Software Engineer, Backend Engineer",
      notice_period: "One month",
      over_18: "yes",
      consent_privacy_notices: "yes",
      excluded_companies: "Example Lever Co, Example Ashby Co",
      daily_limit: "15",
      min_match_score: "0",
    },
    USER,
  );
  await store.put("resumes/x.pdf", png, "application/pdf");
  await saveResume(
    db,
    { resumeKey: "resumes/x.pdf", resumeFilename: "x.pdf", data: profile },
    USER,
  );
  await runFilters(db, USER);
  await runScoring(db, null, 100, USER);
  await enqueueQualifying(db, USER);
  return { db, store };
}

describe("pause", () => {
  it("hands the worker nothing while paused, and carries on after", async () => {
    const { db } = await setUp();

    await setPaused(db, true, USER);
    await setPaused(db, true, USER);
    expect(await isPaused(db, USER)).toBe(true);
    expect(await prepareNext(db, null, fetcher, now)).toEqual({ kind: "idle", reason: "paused" });

    await setPaused(db, false, USER);
    expect(await isPaused(db, USER)).toBe(false);
    expect((await prepareNext(db, null, fetcher, now)).kind).toBe("job");
  });

  it("survives the questionnaire being saved again", async () => {
    const { db } = await setUp();
    await setPaused(db, true, USER);
    await saveQuestionnaire(db, { work_countries: "Kenya" }, USER);

    expect(await isPaused(db, USER)).toBe(true);
  });
});

describe("real submission switch", () => {
  it("is off in tests, so jobs are handed out as dry runs", async () => {
    const { db } = await setUp();

    expect(realSubmitEnabled()).toBe(false);
    const next = await prepareNext(db, null, fetcher, now);
    expect(next.kind === "job" && next.submit).toBe(false);
  });

  it("refuses a worker that claims it submitted while the switch is off", async () => {
    const { db, store } = await setUp();
    const next = await prepareNext(db, null, fetcher, now);
    if (next.kind !== "job") throw new Error("expected a job");

    expect(
      await recordResult(
        db,
        store,
        { applicationId: next.applicationId, outcome: "submitted" },
        now,
      ),
    ).toBe(false);
    const [row] = await db.select().from(applications);
    expect(row).toMatchObject({ status: "filling", submittedAt: null });
  });
});

describe("deleteAllUserData", () => {
  it("removes the resume, profile, answers, applications and screenshots, and keeps public job listings", async () => {
    const { db, store } = await setUp();
    const next = await prepareNext(db, null, fetcher, now);
    if (next.kind !== "job") throw new Error("expected a job");
    await recordResult(
      db,
      store,
      { applicationId: next.applicationId, outcome: "filled", screenshot: png },
      now,
    );
    await setPaused(db, true, USER);
    expect(store.files.size).toBe(2);
    const jobCount = await db.$count(jobs);

    const result = await deleteAllUserData(db, store, USER);

    expect(result.files).toBe(2);
    expect(store.files.size).toBe(0);
    expect(await db.$count(profileTable)).toBe(0);
    expect(await db.$count(answers)).toBe(0);
    expect(await db.$count(applications)).toBe(0);
    expect(await db.$count(applicationAnswers)).toBe(0);
    expect(await db.$count(jobs)).toBe(jobCount);
    expect(await db.$count(jobMatches)).toBe(0);
  });

  it("is safe to run when there is nothing to delete", async () => {
    expect(await deleteAllUserData(await createLocalDb(), memoryStore(), USER)).toEqual({
      files: 0,
      applications: 0,
    });
  });
});
