import { readFileSync } from "node:fs";

import { createLocalDb } from "@/lib/db/local";
import { FIXTURE_COMPANIES } from "@/lib/jobs/companies";
import { ingestAll } from "@/lib/jobs/ingest";
import { seedCompanies } from "@/lib/jobs/repo";
import { saveQuestionnaire } from "@/lib/questions/repo";

import { filterCounts, runFilters } from "../run-filters";

/** The made-up signed-in person these tests act as. */
const USER = "user-a";

const fetcher = async (url: string) => {
  const company = FIXTURE_COMPANIES.find((candidate) => url.includes(`/${candidate.boardToken}`));
  return JSON.parse(readFileSync(`fixtures/feeds/${company?.boardToken}.json`, "utf8"));
};

describe("runFilters", () => {
  it("stores a verdict on every job and updates it when the answers change", async () => {
    const db = await createLocalDb();
    await seedCompanies(db, FIXTURE_COMPANIES);
    await ingestAll(db, fetcher);
    await saveQuestionnaire(
      db,
      {
        work_countries: "Kenya, Uganda",
        work_mode: "Any",
        target_roles: "Software Engineer, Backend Engineer",
        min_salary: "60000",
        salary_currency: "USD",
      },
      USER,
    );

    expect(await runFilters(db, USER)).toEqual({ pass: 3, title: 3, location: 1, pay: 1 });
    expect(await filterCounts(db, USER)).toEqual({ pass: 3, title: 3, location: 1, pay: 1 });

    await saveQuestionnaire(
      db,
      {
        work_countries: "Kenya, Uganda",
        work_mode: "Remote only",
        target_roles: "Software Engineer, Backend Engineer",
      },
      USER,
    );

    expect(await runFilters(db, USER)).toEqual({ pass: 3, title: 3, work_mode: 2 });
  });
});
