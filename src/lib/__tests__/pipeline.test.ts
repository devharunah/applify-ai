import { readFileSync } from "node:fs";

import { eq } from "drizzle-orm";

import { isBusy, listActivity, markStep } from "@/lib/activity";
import type { Db } from "@/lib/db";
import { createLocalDb } from "@/lib/db/local";
import { activity, applications } from "@/lib/db/schema";
import { FIXTURE_COMPANIES } from "@/lib/jobs/companies";
import type { FeedFetcher } from "@/lib/jobs/types";
import { saveResume } from "@/lib/profile/repo";
import { saveQuestionnaire } from "@/lib/questions/repo";
import { parseResumeOffline } from "@/lib/resume/offline";

import {
  type PipelineDeps,
  type PipelineStep,
  peopleWithProfiles,
  plural,
  runStep,
} from "../pipeline";

const profile = parseResumeOffline(
  readFileSync("fixtures/sample-resume.txt", "utf8"),
  new Date("2026-12-14"),
);

const fetcher: FeedFetcher = async (url) => {
  const company = FIXTURE_COMPANIES.find((candidate) => url.includes(`/${candidate.boardToken}`));
  if (!company) throw new Error("Feed answered 404");
  return JSON.parse(readFileSync(`fixtures/feeds/${company.boardToken}.json`, "utf8"));
};

const deps: PipelineDeps = { ai: null, fetcher, companies: FIXTURE_COMPANIES, discover: false };

async function personWithResume(db: Db, userId: string, extra: Record<string, string> = {}) {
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
      excluded_companies: "",
      daily_limit: "15",
      min_match_score: "75",
      ...extra,
    },
    userId,
  );
  await saveResume(
    db,
    { resumeKey: `resumes/${userId}.pdf`, resumeFilename: "r.pdf", data: profile },
    userId,
  );
}

/** Runs a whole pipeline the way the browser and the scheduled job do: step after step until `next` is null. */
async function runAll(db: Db, userIds: string[], ownerId: string | null) {
  const seen: string[] = [];
  let request: { step: PipelineStep | null; round: number } = { step: "discover", round: 0 };
  for (let call = 0; request.step && call < 20; call += 1) {
    const result = await runStep(db, deps, {
      runId: "run-test-1",
      step: request.step,
      round: request.round,
      userIds,
      ownerId,
    });
    seen.push(request.step);
    request = { step: result.next, round: result.round };
  }
  return seen;
}

describe("the pipeline", () => {
  it("runs every step in order and queues the good matches", async () => {
    const db = await createLocalDb();
    await personWithResume(db, "user-a");

    expect(await runAll(db, ["user-a"], "user-a")).toEqual([
      "discover",
      "refresh",
      "filter",
      "score",
      "queue",
    ]);

    const queued = await db.select().from(applications).where(eq(applications.userId, "user-a"));
    expect(queued.length).toBeGreaterThan(0);

    const feed = await listActivity(db, "user-a");
    expect(feed.map((entry) => entry.step).sort()).toEqual([
      "discover",
      "filter",
      "queue",
      "refresh",
      "score",
    ]);
    expect(feed.every((entry) => entry.status === "done")).toBe(true);
    expect(feed.find((entry) => entry.step === "queue")?.message).toMatch(
      /^Queued \d+ jobs? for applying\.$/,
    );
    expect(await isBusy(db, "user-a")).toBe(false);
  });

  it("keeps each person's steps to themselves, and shows shared steps to everyone", async () => {
    const db = await createLocalDb();
    await personWithResume(db, "user-a");
    await personWithResume(db, "user-b", { target_roles: "Nurse" });

    // A scheduled run works for everyone with a resume; shared steps belong to nobody.
    expect((await peopleWithProfiles(db)).sort()).toEqual(["user-a", "user-b"]);
    await runAll(db, ["user-a", "user-b"], null);

    const a = await listActivity(db, "user-a");
    const b = await listActivity(db, "user-b");
    expect(
      a
        .filter((entry) => entry.shared)
        .map((entry) => entry.step)
        .sort(),
    ).toEqual(["discover", "refresh"]);
    expect(a.filter((entry) => !entry.shared)).toHaveLength(3);
    expect(b.filter((entry) => !entry.shared)).toHaveLength(3);
    const aIds = new Set(a.filter((entry) => !entry.shared).map((entry) => entry.id));
    expect(b.some((entry) => aIds.has(entry.id))).toBe(false);
    expect(b.find((entry) => entry.step === "queue")?.message).toBe(
      "No new jobs scored high enough to apply to.",
    );
  });

  it("says why nothing is queued when the questionnaire is not finished", async () => {
    const db = await createLocalDb();
    await saveResume(
      db,
      { resumeKey: "resumes/c.pdf", resumeFilename: "r.pdf", data: profile },
      "user-c",
    );
    await runAll(db, ["user-c"], "user-c");
    const feed = await listActivity(db, "user-c");
    expect(feed.find((entry) => entry.step === "queue")?.message).toContain(
      "Answer the questionnaire first",
    );
  });

  it("carries on when the remote job boards are down", async () => {
    const db = await createLocalDb();
    await personWithResume(db, "user-a");
    const down: PipelineDeps = {
      ...deps,
      discover: true,
      fetcher: async () => {
        throw new Error("down");
      },
    };
    const result = await runStep(db, down, {
      runId: "run-x-1",
      step: "discover",
      round: 0,
      userIds: ["user-a"],
      ownerId: "user-a",
    });
    expect(result.next).toBe("refresh");
    const [row] = await listActivity(db, "user-a");
    expect(row?.status).toBe("done");
  });
});

describe("the activity log", () => {
  it("marks a line that needs the person, such as a parked job", async () => {
    const db = await createLocalDb();
    await markStep(
      db,
      { userId: "user-a", runId: "app-1", step: "apply" },
      "done",
      "Parked a job.",
      true,
    );
    await markStep(
      db,
      { userId: "user-a", runId: "app-2", step: "apply" },
      "done",
      "Filled a form.",
    );
    const feed = await listActivity(db, "user-a");
    expect(feed.find((entry) => entry.runId === "app-1")?.attention).toBe(true);
    expect(feed.find((entry) => entry.runId === "app-2")?.attention).toBe(false);
  });

  it("writes plurals properly", () => {
    expect(plural(1, "best match")).toBe("1 best match");
    expect(plural(4, "best match")).toBe("4 best matches");
    expect(plural(3, "job")).toBe("3 jobs");
  });

  it("updates one line per run, step and person, and a step left running too long shows as failed", async () => {
    const db = await createLocalDb();
    const where = { userId: "user-a", runId: "run-y-1", step: "score" };
    await markStep(db, where, "started", "Scoring…");
    expect(await isBusy(db, "user-a")).toBe(true);
    await markStep(db, where, "started", "Scoring… 10 to go.");
    await markStep(db, where, "done", "Scored.");
    const feed = await listActivity(db, "user-a");
    expect(feed).toHaveLength(1);
    expect(feed[0]).toMatchObject({ status: "done", message: "Scored." });

    await markStep(db, { ...where, runId: "run-y-2" }, "started", "Scoring…");
    await db
      .update(activity)
      .set({ updatedAt: new Date(Date.now() - 60 * 60_000) })
      .where(eq(activity.runId, "run-y-2"));
    expect(
      (await listActivity(db, "user-a")).find((entry) => entry.runId === "run-y-2")?.status,
    ).toBe("failed");
    expect(await isBusy(db, "user-a")).toBe(false);
    expect(await listActivity(db, "user-b")).toEqual([]);
  });
});
