import { readFileSync } from "node:fs";

import { eq } from "drizzle-orm";

import type { Db } from "@/lib/db";
import { createLocalDb } from "@/lib/db/local";
import { applicationAnswers, applications, jobs, profile as profileTable } from "@/lib/db/schema";
import { FIXTURE_COMPANIES } from "@/lib/jobs/companies";
import { ingestAll } from "@/lib/jobs/ingest";
import { seedCompanies } from "@/lib/jobs/repo";
import type { FeedFetcher } from "@/lib/jobs/types";
import { runFilters } from "@/lib/match/run-filters";
import { runScoring } from "@/lib/match/run-scoring";
import { saveResume } from "@/lib/profile/repo";
import { saveQuestionnaire } from "@/lib/questions/repo";
import { parseResumeOffline } from "@/lib/resume/offline";
import type { FileStore, StoredFile } from "@/lib/storage/types";

import { setSendForReal } from "@/lib/settings";
import { enqueueQualifying, planFromPage, prepareNext, recordResult, statusCounts } from "../queue";
import { listApplications } from "../repo";

/** The made-up signed-in person these tests act as. */
const USER = "user-a";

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

const baseAnswers = {
  work_countries: "Kenya, Uganda",
  needs_sponsorship: "no",
  work_mode: "Any",
  target_roles: "Software Engineer, Backend Engineer, Nurse",
  notice_period: "One month",
  over_18: "yes",
  consent_privacy_notices: "yes",
  // Greenhouse only, unless a test says otherwise: Lever forms are planned a different way.
  excluded_companies: "Example Lever Co, Example Ashby Co",
  daily_limit: "15",
  min_match_score: "0",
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

async function setUp(answers: Record<string, string> = {}): Promise<Db> {
  const db = await createLocalDb();
  await seedCompanies(db, FIXTURE_COMPANIES);
  await ingestAll(db, fetcher);
  await saveQuestionnaire(db, { ...baseAnswers, ...answers }, USER);
  await saveResume(
    db,
    {
      resumeKey: "resumes/x.pdf",
      resumeFilename: "Jordan Avery.pdf",
      data: profile,
    },
    USER,
  );
  await runFilters(db, USER);
  await runScoring(db, null, 100, USER);
  return db;
}

const now = new Date("2026-12-14T10:00:00Z");

describe("enqueueQualifying", () => {
  it("queues only supported, passing jobs at or above the minimum score, once", async () => {
    const db = await setUp({
      min_match_score: "75",
      target_roles: "Software Engineer, Backend Engineer",
      excluded_companies: "",
    });

    // At 75 or more: the remote backend role (Greenhouse), the remote payments role (Lever)
    // and the Nairobi full-stack role (Ashby). Ashby's other backend role scores below 75.
    expect(await enqueueQualifying(db, USER)).toEqual({ queued: 3 });
    expect(await enqueueQualifying(db, USER)).toEqual({ queued: 0 });
    expect(await statusCounts(db, USER)).toEqual({ queued: 3 });
  });

  it("refuses before the resume and the questions are in", async () => {
    const empty = await createLocalDb();
    expect(await enqueueQualifying(empty, USER)).toEqual({ queued: 0, blocked: "no_profile" });

    await saveResume(
      empty,
      { resumeKey: "resumes/x.pdf", resumeFilename: "x.pdf", data: profile },
      USER,
    );
    expect(await enqueueQualifying(empty, USER)).toEqual({
      queued: 0,
      blocked: "questionnaire_incomplete",
    });
  });
});

describe("prepareNext", () => {
  it("hands out the best job first, fully planned, and logs every answer", async () => {
    const db = await setUp();
    await enqueueQualifying(db, USER);

    const next = await prepareNext(db, null, fetcher, now);

    if (next.kind !== "job") throw new Error(`expected a job, got ${JSON.stringify(next)}`);
    expect(next.title).toBe("Senior Backend Engineer");
    expect(next.formUrl).toBe(
      "https://job-boards.greenhouse.io/embed/job_app?for=example-gh&token=1001",
    );
    expect(next.resumeFilename).toBe("Jordan Avery.pdf");
    expect(next.fields?.find((field) => field.id === "question_102")?.value).toBe("No");

    const log = await db
      .select()
      .from(applicationAnswers)
      .where(eq(applicationAnswers.applicationId, next.applicationId));
    expect(log).toHaveLength(next.fields?.length ?? -1);
    expect(log.find((row) => row.question === "Resume/CV")?.answer).toBe("(your resume file)");
    expect(log.find((row) => row.question === "What is your current salary?")).toMatchObject({
      classification: "risky",
      answer: null,
      source: "none",
    });
    expect(await statusCounts(db, USER)).toMatchObject({ filling: 1 });
  });

  it("parks a job that needs the user and moves straight on to the next", async () => {
    // Without consent to tick the privacy notice, every practice form parks.
    const db = await setUp({ consent_privacy_notices: "no" });
    await enqueueQualifying(db, USER);

    const next = await prepareNext(db, null, fetcher, now);

    expect(next).toEqual({ kind: "idle", reason: "empty" });
    const parked = await db.select().from(applications);
    expect(parked.length).toBeGreaterThan(0);
    expect(
      parked.every((row) => row.status === "parked" && row.parkReason === "consent_not_given"),
    ).toBe(true);
    expect(parked[0]?.parkQuestion).toBe("I have read and agree to the Candidate Privacy Notice");
  });

  it("stops at the daily limit and starts again the next day", async () => {
    const db = await setUp({ daily_limit: "1" });
    expect((await enqueueQualifying(db, USER)).queued).toBeGreaterThanOrEqual(2);
    const store = memoryStore();

    const first = await prepareNext(db, null, fetcher, now);
    if (first.kind !== "job") throw new Error("expected a job");
    await recordResult(db, store, { applicationId: first.applicationId, outcome: "filled" }, now);

    expect(await prepareNext(db, null, fetcher, now)).toEqual({
      kind: "idle",
      reason: "daily_limit",
    });

    const tomorrow = new Date("2026-12-15T08:00:00Z");
    expect((await prepareNext(db, null, fetcher, tomorrow)).kind).toBe("job");
  });

  it("marks the job failed when its form can no longer be read", async () => {
    const db = await setUp();
    await enqueueQualifying(db, USER);
    const closed: FeedFetcher = async () => {
      throw new Error("Feed answered 404");
    };

    expect(await prepareNext(db, null, closed, now)).toEqual({ kind: "idle", reason: "empty" });
    expect(Object.keys(await statusCounts(db, USER))).toEqual(["failed"]);
  });

  it("puts a form abandoned mid-fill back in the queue after fifteen minutes", async () => {
    const db = await setUp({ target_roles: "Backend Engineer" });
    await enqueueQualifying(db, USER);

    const first = await prepareNext(db, null, fetcher, now);
    expect(first.kind).toBe("job");
    expect(await prepareNext(db, null, fetcher, new Date(now.getTime() + 60_000))).toEqual({
      kind: "idle",
      reason: "empty",
    });

    const later = await prepareNext(db, null, fetcher, new Date(now.getTime() + 16 * 60_000));
    expect(
      later.kind === "job" && first.kind === "job" && later.applicationId === first.applicationId,
    ).toBe(true);
  });

  it("marks a form for sending only when the server and the person both allow it", async () => {
    const firstJob = async (sendForReal: boolean) => {
      const db = await setUp({ target_roles: "Backend Engineer" });
      await enqueueQualifying(db, USER);
      if (sendForReal) await setSendForReal(db, true, USER);
      return prepareNext(db, null, fetcher, now);
    };

    // The person's switch alone does nothing while the server's is off.
    expect(await firstJob(true)).toMatchObject({ kind: "job", submit: false });

    process.env["ALLOW_REAL_SUBMIT"] = "true";
    try {
      expect(await firstJob(false)).toMatchObject({ kind: "job", submit: false });
      expect(await firstJob(true)).toMatchObject({ kind: "job", submit: true });
    } finally {
      Reflect.deleteProperty(process.env, "ALLOW_REAL_SUBMIT");
    }
    // Three fresh databases.
  }, 30_000);

  it("with real submission on, parks a form abandoned mid-fill instead of trying it again", async () => {
    const db = await setUp({ target_roles: "Backend Engineer" });
    await enqueueQualifying(db, USER);
    const queuedAtStart = (await statusCounts(db, USER))["queued"] ?? 0;
    expect((await prepareNext(db, null, fetcher, now)).kind).toBe("job");

    process.env["ALLOW_REAL_SUBMIT"] = "true";
    try {
      await prepareNext(db, null, fetcher, new Date(now.getTime() + 16 * 60_000));
    } finally {
      Reflect.deleteProperty(process.env, "ALLOW_REAL_SUBMIT");
    }

    const parked = await listApplications(db, "parked", USER);
    expect(parked).toHaveLength(1);
    expect(parked[0]?.parkReason).toBe("submit_unconfirmed");
    // The abandoned one was not handed out again.
    expect((await statusCounts(db, USER))["queued"] ?? 0).toBeLessThan(queuedAtStart);
  });

  it("says the queue is empty when nobody has anything queued", async () => {
    expect(await prepareNext(await createLocalDb(), null, fetcher, now)).toEqual({
      kind: "idle",
      reason: "empty",
    });
  });

  it("does nothing for someone whose resume is gone", async () => {
    const db = await setUp();
    await enqueueQualifying(db, USER);
    await db.delete(profileTable).where(eq(profileTable.userId, USER));

    expect(await prepareNext(db, null, fetcher, now)).toEqual({
      kind: "idle",
      reason: "no_profile",
    });
  });
});

describe("recordResult", () => {
  it("records a dry run with its screenshot, and never calls it submitted", async () => {
    const db = await setUp();
    await enqueueQualifying(db, USER);
    const store = memoryStore();
    const next = await prepareNext(db, null, fetcher, now);
    if (next.kind !== "job") throw new Error("expected a job");

    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
    expect(
      await recordResult(
        db,
        store,
        { applicationId: next.applicationId, outcome: "filled", screenshot: png },
        now,
      ),
    ).toBe(true);

    const [row] = await db
      .select()
      .from(applications)
      .where(eq(applications.id, next.applicationId));
    expect(row).toMatchObject({
      status: "dry_run",
      screenshotKey: `screenshots/${USER}/${next.applicationId}.png`,
      submittedAt: null,
    });
    expect(store.files.get(`screenshots/${USER}/${next.applicationId}.png`)?.contentType).toBe(
      "image/png",
    );
  });

  it("records a parking from the page, such as a CAPTCHA", async () => {
    const db = await setUp();
    await enqueueQualifying(db, USER);
    const next = await prepareNext(db, null, fetcher, now);
    if (next.kind !== "job") throw new Error("expected a job");

    await recordResult(
      db,
      memoryStore(),
      {
        applicationId: next.applicationId,
        outcome: "parked",
        parkReason: "captcha",
        detail: "The page showed a CAPTCHA challenge.",
      },
      now,
    );

    const [row] = await db
      .select()
      .from(applications)
      .where(eq(applications.id, next.applicationId));
    expect(row).toMatchObject({
      status: "parked",
      parkReason: "captcha",
      parkQuestion: "The page showed a CAPTCHA challenge.",
    });
  });

  it("ignores a report about an application the worker does not hold", async () => {
    const db = await setUp();
    await enqueueQualifying(db, USER);
    const [queued] = await db.select().from(applications);

    expect(
      await recordResult(
        db,
        memoryStore(),
        { applicationId: queued?.id ?? "", outcome: "filled" },
        now,
      ),
    ).toBe(false);
    expect(await db.$count(jobs)).toBeGreaterThan(0);
    expect((await statusCounts(db, USER))["dry_run"]).toBeUndefined();
  });
});

describe("sites with no published question list", () => {
  const leverFields = [
    { id: "name", label: "Full name", type: "text" as const, required: true },
    { id: "resume", label: "Resume/CV", type: "file" as const, required: true },
    {
      id: "cards[x][field0]",
      label: "Will you now or in the future require sponsorship?",
      type: "select" as const,
      required: true,
      options: ["Yes", "No"],
    },
  ];

  async function claimLever() {
    const db = await setUp({ target_roles: "Payments", excluded_companies: "Example Ashby Co" });
    expect(await enqueueQualifying(db, USER)).toEqual({ queued: 1 });
    const next = await prepareNext(db, null, fetcher, now);
    if (next.kind !== "job") throw new Error("expected a job");
    return { db, next };
  }

  it("hands the worker the form address with no plan yet", async () => {
    const { next } = await claimLever();

    expect(next).toMatchObject({
      platform: "lever",
      formUrl: "https://jobs.lever.co/example-lever/aaaa1111/apply",
      fields: null,
    });
  });

  it("only sends the worker to the job site's own address", async () => {
    const db = await setUp({ target_roles: "Payments", excluded_companies: "Example Ashby Co" });
    // A feed entry pointing somewhere else must never be opened by the worker.
    await db
      .update(jobs)
      .set({ applyUrl: "https://evil.example.net/apply" })
      .where(eq(jobs.platform, "lever"));
    await enqueueQualifying(db, USER);

    expect(await prepareNext(db, null, fetcher, now)).toEqual({ kind: "idle", reason: "empty" });
    expect(await statusCounts(db, USER)).toEqual({ parked: 1 });
  });

  it("plans the questions the worker read, and logs them", async () => {
    const { db, next } = await claimLever();

    const plan = await planFromPage(db, null, next.applicationId, leverFields, now);

    if (plan.kind !== "plan") throw new Error("expected a plan");
    expect(plan.fields.map((field) => field.value)).toEqual(["Jordan Avery", "resume", "No"]);
    expect(await db.$count(applicationAnswers)).toBe(3);
  });

  it("parks when a question read off the page needs the user", async () => {
    const { db, next } = await claimLever();
    const risky = {
      id: "cards[x][field1]",
      label: "Are you a Singapore citizen?",
      type: "select" as const,
      required: true,
      options: ["Yes", "No"],
    };

    expect(await planFromPage(db, null, next.applicationId, [...leverFields, risky], now)).toEqual({
      kind: "parked",
    });
    const [row] = await db
      .select()
      .from(applications)
      .where(eq(applications.id, next.applicationId));
    expect(row).toMatchObject({
      status: "parked",
      parkReason: "risky_question",
      parkQuestion: "Are you a Singapore citizen?",
    });
  });

  it("refuses a plan for an application the worker does not hold", async () => {
    const { db, next } = await claimLever();
    await recordResult(
      db,
      memoryStore(),
      { applicationId: next.applicationId, outcome: "failed" },
      now,
    );

    expect(await planFromPage(db, null, next.applicationId, leverFields, now)).toEqual({
      kind: "refused",
    });
  });
});
