import { readFileSync } from "node:fs";

import { eq } from "drizzle-orm";

import { createLocalDb } from "@/lib/db/local";
import { applications } from "@/lib/db/schema";
import { FIXTURE_COMPANIES } from "@/lib/jobs/companies";
import { ingestAll } from "@/lib/jobs/ingest";
import { seedCompanies } from "@/lib/jobs/repo";
import type { FeedFetcher } from "@/lib/jobs/types";
import { runFilters } from "@/lib/match/run-filters";
import { runScoring } from "@/lib/match/run-scoring";
import { saveResume } from "@/lib/profile/repo";
import { getAnswers, listLaterAnswers, saveQuestionnaire } from "@/lib/questions/repo";
import { parseResumeOffline } from "@/lib/resume/offline";

import { answerParked, openQuestions, retryApplication } from "../parked";
import { enqueueQualifying, prepareNext, statusCounts } from "../queue";

/** The made-up signed-in person these tests act as. */
const USER = "user-a";

const profile = parseResumeOffline(
  readFileSync("fixtures/sample-resume.txt", "utf8"),
  new Date("2026-12-14"),
);
const baseQuestions = JSON.parse(readFileSync("fixtures/forms/greenhouse-questions.json", "utf8"));

const CLEARANCE = "Do you hold an active security clearance?";
const yesNo = [
  { label: "Yes", value: 1 },
  { label: "No", value: 0 },
];

/** The practice form plus one required risky question. */
const questions = {
  ...baseQuestions,
  questions: [
    ...baseQuestions.questions,
    {
      label: CLEARANCE,
      required: true,
      fields: [{ name: "question_900", type: "multi_value_single_select", values: yesNo }],
    },
  ],
};

const fetcher: FeedFetcher = async (url) => {
  if (url.includes("questions=true")) return questions;
  const company = FIXTURE_COMPANIES.find((candidate) => url.includes(`/${candidate.boardToken}`));
  return JSON.parse(readFileSync(`fixtures/feeds/${company?.boardToken}.json`, "utf8"));
};

const now = new Date("2026-12-14T10:00:00Z");

async function parkedDb() {
  const db = await createLocalDb();
  await seedCompanies(db, FIXTURE_COMPANIES);
  await ingestAll(db, fetcher);
  await saveQuestionnaire(
    db,
    {
      work_countries: "Kenya, Uganda",
      needs_sponsorship: "no",
      work_mode: "Any",
      target_roles: "Software Engineer, Backend Engineer, Nurse",
      notice_period: "One month",
      over_18: "yes",
      consent_privacy_notices: "yes",
      excluded_companies: "Example Lever Co, Example Ashby Co",
      daily_limit: "15",
      min_match_score: "0",
    },
    USER,
  );
  await saveResume(
    db,
    { resumeKey: "resumes/x.pdf", resumeFilename: "x.pdf", data: profile },
    USER,
  );
  await runFilters(db, USER);
  await runScoring(db, null, 100, USER);
  expect((await enqueueQualifying(db, USER)).queued).toBeGreaterThanOrEqual(2);
  // Every form asks the clearance question, so every job parks.
  expect(await prepareNext(db, null, fetcher, now)).toEqual({ kind: "idle", reason: "empty" });
  return db;
}

describe("answering a parked question", () => {
  it("parks on the risky question and lists it as open", async () => {
    const db = await parkedDb();
    const parked = await db.select().from(applications);

    expect(parked.length).toBeGreaterThanOrEqual(2);
    expect(parked.every((row) => row.status === "parked" && row.parkQuestion === CLEARANCE)).toBe(
      true,
    );

    const open = await openQuestions(db, parked[0]?.id ?? "");
    expect(open.map((question) => question.question)).toEqual([CLEARANCE]);
    expect(open[0]?.options).toEqual(["Yes", "No"]);
  });

  it("saves the answer once, requeues every job stuck on that question, and uses it from then on", async () => {
    const db = await parkedDb();
    const parked = await db.select().from(applications);
    const [open] = await openQuestions(db, parked[0]?.id ?? "");

    const outcome = await answerParked(db, parked[0]?.id ?? "", { [open?.id ?? ""]: "No" }, USER);

    expect(outcome).toEqual({ ok: true, requeued: parked.length });
    expect(await statusCounts(db, USER)).toEqual({ queued: parked.length });
    expect((await listLaterAnswers(db, USER)).map((row) => [row.question, row.answer])).toEqual([
      [CLEARANCE, "No"],
    ]);

    const next = await prepareNext(db, null, fetcher, now);
    if (next.kind !== "job") throw new Error("expected a job after answering");
    expect(next.fields?.find((field) => field.id === "question_900")).toMatchObject({
      value: "No",
      source: "answers",
    });
  });

  it("keeps later answers when the questionnaire is saved again", async () => {
    const db = await parkedDb();
    const [first] = await db.select().from(applications);
    const [open] = await openQuestions(db, first?.id ?? "");
    await answerParked(db, first?.id ?? "", { [open?.id ?? ""]: "No" }, USER);

    await saveQuestionnaire(db, { work_countries: "Kenya" }, USER);

    expect(Object.values(await getAnswers(db, USER))).toContain("No");
    expect(await listLaterAnswers(db, USER)).toHaveLength(1);
  });

  it("refuses an answer that is not one of the form's choices, and an empty one", async () => {
    const db = await parkedDb();
    const [first] = await db.select().from(applications);
    const [open] = await openQuestions(db, first?.id ?? "");

    expect(
      await answerParked(db, first?.id ?? "", { [open?.id ?? ""]: "Maybe" }, USER),
    ).toMatchObject({
      ok: false,
    });
    expect(await answerParked(db, first?.id ?? "", {}, USER)).toEqual({
      ok: false,
      error: "Answer at least one question.",
    });
    expect(await listLaterAnswers(db, USER)).toHaveLength(0);
  });

  it("refuses to answer for an application that is not parked", async () => {
    const db = await parkedDb();
    const [first] = await db.select().from(applications);
    await db
      .update(applications)
      .set({ status: "dry_run" })
      .where(eq(applications.id, first?.id ?? ""));

    expect(await answerParked(db, first?.id ?? "", { x: "No" }, USER)).toMatchObject({ ok: false });
  });
});

describe("retryApplication", () => {
  it("requeues parked and failed applications only", async () => {
    const db = await parkedDb();
    const [first, second] = await db.select().from(applications);
    await db
      .update(applications)
      .set({ status: "dry_run" })
      .where(eq(applications.id, second?.id ?? ""));

    expect(await retryApplication(db, first?.id ?? "", USER)).toBe(true);
    expect(await retryApplication(db, second?.id ?? "", USER)).toBe(false);

    const [again] = await db
      .select()
      .from(applications)
      .where(eq(applications.id, first?.id ?? ""));
    expect(again).toMatchObject({ status: "queued", parkReason: null, parkQuestion: null });
  });
});
