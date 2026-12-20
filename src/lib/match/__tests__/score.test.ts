import { readFileSync } from "node:fs";

import type { AiClient, StructuredRequest } from "@/lib/ai";
import { createLocalDb } from "@/lib/db/local";
import { FIXTURE_COMPANIES } from "@/lib/jobs/companies";
import { ingestAll } from "@/lib/jobs/ingest";
import { seedCompanies } from "@/lib/jobs/repo";
import { saveResume } from "@/lib/profile/repo";
import { saveQuestionnaire } from "@/lib/questions/repo";
import { parseResumeOffline } from "@/lib/resume/offline";

import { runFilters } from "../run-filters";
import { clearScores, listRankedJobs, runScoring } from "../run-scoring";
import { SCORE_SYSTEM_PROMPT, scoreJob, scoreJobOffline } from "../score";

/** The made-up signed-in person these tests act as. */
const USER = "user-a";

const profile = parseResumeOffline(
  readFileSync("fixtures/sample-resume.txt", "utf8"),
  new Date("2026-12-14"),
);
const roles = ["Software Engineer", "Backend Engineer"];

const backend = {
  title: "Senior Backend Engineer",
  companyName: "Example Co",
  location: "Remote",
  description:
    "Build payment APIs in TypeScript, Node.js and PostgreSQL. Docker and AWS in production.",
};

describe("scoreJobOffline", () => {
  it("scores a close match high and names the matching skills", () => {
    const result = scoreJobOffline(backend, profile, roles);

    expect(result.score).toBe(100);
    expect(result.reason).toContain(
      "Mentions 5 of your skills (TypeScript, Node.js, PostgreSQL, Docker, AWS).",
    );
  });

  it("scores an unrelated job low", () => {
    const result = scoreJobOffline(
      {
        title: "Staff Nurse",
        companyName: "Example Co",
        location: "Kampala",
        description: "Provide ward care.",
      },
      profile,
      roles,
    );

    expect(result.score).toBeLessThan(30);
    expect(result.reason).toContain("Mentions none of the skills on your resume.");
  });

  it("marks down a level far from the candidate's", () => {
    const junior = scoreJobOffline(
      { ...backend, title: "Software Engineering Intern" },
      profile,
      roles,
    );

    expect(junior.score).toBeLessThan(scoreJobOffline(backend, profile, roles).score);
    expect(junior.reason).toContain("The level (intern) is far from yours (senior).");
  });

  it("does not mistake Java for JavaScript", () => {
    const result = scoreJobOffline(
      { ...backend, description: "We write Java services." },
      profile,
      roles,
    );

    expect(result.reason).not.toContain("JavaScript");
  });
});

describe("scoreJob with AI", () => {
  it("sends the job and the profile, but no contact details", async () => {
    let sent: StructuredRequest<unknown> | undefined;
    const ai: AiClient = {
      async structured<T>(request: StructuredRequest<T>) {
        sent = request as StructuredRequest<unknown>;
        return request.schema.parse({
          score: 91,
          reason: "Strong backend fit. No gaps found.",
          eligibility: "ok",
        });
      },
    };

    const result = await scoreJob(backend, profile, roles, ai);

    expect(result).toEqual({
      score: 91,
      reason: "Strong backend fit. No gaps found.",
      method: "ai",
    });
    expect(sent?.model).toBe("fast");
    expect(sent?.system).toBe(SCORE_SYSTEM_PROMPT);
    expect(sent?.user).toContain("Senior Backend Engineer");
    expect(sent?.user).toContain("TypeScript");
    expect(sent?.user).not.toContain("jordan.avery@example.com");
    expect(sent?.user).not.toContain("555 0100");
    expect(sent?.user).not.toContain("Jordan Avery");
  });

  it("scores a job closed to where the candidate can work as 0, and says why", async () => {
    let sent = "";
    const ai: AiClient = {
      async structured<T>(request: StructuredRequest<T>) {
        sent = request.user;
        return request.schema.parse({
          score: 88,
          reason: "Strong fit. Open to UK residents only.",
          eligibility: "restricted",
        });
      },
    };

    const result = await scoreJob(backend, profile, roles, ai, {
      livesIn: ["uganda"],
      canWorkIn: ["Uganda", "Kenya"],
      workMode: "Remote only",
    });

    expect(result.score).toBe(0);
    expect(result.reason).toContain("UK residents only");
    expect(sent).toContain('"candidateLivesIn":["uganda"]');
    expect(sent).toContain("Remote only");
  });

  it("rejects a score outside 0 to 100", async () => {
    const ai: AiClient = {
      async structured<T>(request: StructuredRequest<T>) {
        return request.schema.parse({ score: 140, reason: "Too keen.", eligibility: "ok" });
      },
    };

    await expect(scoreJob(backend, profile, roles, ai)).rejects.toThrow();
  });
});

describe("runScoring", () => {
  const fetcher = async (url: string) => {
    const company = FIXTURE_COMPANIES.find((candidate) => url.includes(`/${candidate.boardToken}`));
    return JSON.parse(readFileSync(`fixtures/feeds/${company?.boardToken}.json`, "utf8"));
  };

  it("scores only jobs that passed the filters, in batches, and ranks them", async () => {
    const db = await createLocalDb();
    await seedCompanies(db, FIXTURE_COMPANIES);
    await ingestAll(db, fetcher);
    await saveQuestionnaire(
      db,
      {
        work_countries: "Kenya, Uganda",
        work_mode: "Any",
        target_roles: roles.join(", "),
      },
      USER,
    );

    expect(await runScoring(db, null, 10, USER)).toMatchObject({
      scored: 0,
      blocked: "no_profile",
    });

    await saveResume(
      db,
      { resumeKey: "resumes/x.pdf", resumeFilename: "x.pdf", data: profile },
      USER,
    );
    await runFilters(db, USER);

    expect(await runScoring(db, null, 2, USER)).toEqual({ scored: 2, failed: 0, remaining: 2 });
    expect(await runScoring(db, null, 10, USER)).toEqual({ scored: 2, failed: 0, remaining: 0 });

    const ranked = await listRankedJobs(db, USER);
    expect(ranked).toHaveLength(4);
    expect(ranked.map((job) => job.score)).toEqual(
      [...ranked.map((job) => job.score)].sort((a, b) => (b ?? 0) - (a ?? 0)),
    );
    expect(ranked[0]?.score).toBeGreaterThanOrEqual(80);
    expect(ranked.every((job) => job.title.includes("Engineer"))).toBe(true);

    await clearScores(db, USER);
    expect(await listRankedJobs(db, USER)).toHaveLength(0);
  });

  it("counts a failed AI call and leaves that job for the next run", async () => {
    const db = await createLocalDb();
    await seedCompanies(db, FIXTURE_COMPANIES);
    await ingestAll(db, fetcher);
    await saveQuestionnaire(
      db,
      { work_countries: "Kenya", target_roles: "Backend Engineer" },
      USER,
    );
    await saveResume(
      db,
      { resumeKey: "resumes/x.pdf", resumeFilename: "x.pdf", data: profile },
      USER,
    );
    await runFilters(db, USER);

    const broken: AiClient = {
      async structured() {
        throw new Error("rate limited");
      },
    };
    const summary = await runScoring(db, broken, 10, USER);

    expect(summary.scored).toBe(0);
    expect(summary.failed).toBeGreaterThan(0);
    expect(summary.remaining).toBe(summary.failed);
  });
});
