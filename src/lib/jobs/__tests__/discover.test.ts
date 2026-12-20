import { readFileSync } from "node:fs";

import { createLocalDb } from "@/lib/db/local";
import { answers, companies } from "@/lib/db/schema";

import { FIXTURE_COMPANIES } from "../companies";
import { checkSome, collectNames, searchTerms, tokensFor } from "../discover";
import { HIMALAYAS, REMOTIVE } from "../discover/boards";
import { feedUrl } from "../sources";
import type { FeedFetcher } from "../types";

const read = (path: string) => JSON.parse(readFileSync(path, "utf8"));

/** Stands in for the network: the two boards, and the made-up company feeds. Anything else is a 404. */
function fakeNetwork(calls: string[] = []): FeedFetcher {
  return async (url) => {
    calls.push(url);
    if (url.startsWith("https://himalayas.app/"))
      return read("fixtures/discovery/himalayas-search.json");
    if (url.startsWith("https://remotive.com/"))
      return read("fixtures/discovery/remotive-search.json");
    const company = FIXTURE_COMPANIES.find((c) => feedUrl(c.platform, c.boardToken) === url);
    if (company) return read(`fixtures/feeds/${company.boardToken}.json`);
    throw new Error("Feed answered 404");
  };
}

const now = new Date("2026-12-20T09:00:00Z");

describe("finding companies through remote job boards", () => {
  it("guesses board names from the board's hint and the company name", () => {
    expect(tokensFor({ name: "Brightpath Labs Inc.", hint: "brightpath" })).toEqual([
      "brightpath",
      "brightpathlabs",
      "brightpath-labs",
    ]);
    expect(tokensFor({ name: "Example Lever Co", hint: null })).toEqual([
      "examplelever",
      "example-lever",
    ]);
  });

  it("reads company names from both boards", () => {
    expect(HIMALAYAS.read(read("fixtures/discovery/himalayas-search.json"))[0]).toEqual({
      name: "Example Greenhouse Co",
      hint: "example-gh",
    });
    expect(REMOTIVE.read(read("fixtures/discovery/remotive-search.json"))).toHaveLength(3);
    expect(HIMALAYAS.read({ nothing: true })).toEqual([]);
  });

  it("collects each name once, never LinkedIn or Indeed, and leaves the boards alone for six hours", async () => {
    const db = await createLocalDb();
    const calls: string[] = [];

    const first = await collectNames(db, fakeNetwork(calls), ["Full Stack Engineer"], now);
    expect(first).toEqual({ ran: true, newNames: 4 });
    expect(calls).toHaveLength(2);

    const soon = await collectNames(
      db,
      fakeNetwork(calls),
      ["Full Stack Engineer"],
      new Date(now.getTime() + 60 * 60_000),
    );
    expect(soon).toEqual({ ran: false, newNames: 0 });
    expect(calls).toHaveLength(2);

    const later = await collectNames(
      db,
      fakeNetwork(calls),
      ["Full Stack Engineer"],
      new Date(now.getTime() + 7 * 60 * 60_000),
    );
    expect(later).toEqual({ ran: true, newNames: 0 });
  });

  it("adds only companies with their own board, marked discovered, and checks each name once", async () => {
    const db = await createLocalDb();
    await collectNames(db, fakeNetwork(), ["Full Stack Engineer"], now);

    const result = await checkSome(db, fakeNetwork(), 10, now);
    expect(result.checked).toBe(4);
    expect(result.remaining).toBe(0);
    expect(result.found.map((found) => `${found.platform}:${found.boardToken}`).sort()).toEqual([
      "greenhouse:example-gh",
      "lever:example-lever",
    ]);

    const rows = await db.select().from(companies);
    expect(rows.map((row) => [row.boardToken, row.source]).sort()).toEqual([
      ["example-gh", "discovered"],
      ["example-lever", "discovered"],
    ]);

    const calls: string[] = [];
    expect((await checkSome(db, fakeNetwork(calls), 10, now)).checked).toBe(0);
    expect(calls).toEqual([]);
  });

  it("searches for everyone's wanted roles, without saying whose", async () => {
    const db = await createLocalDb();
    await db.insert(answers).values([
      {
        userId: "a",
        key: "target_roles",
        question: "q",
        answer: "Frontend Developer, React Developer",
        source: "questionnaire",
      },
      {
        userId: "b",
        key: "target_roles",
        question: "q",
        answer: "frontend developer\nData Analyst",
        source: "questionnaire",
      },
    ]);
    expect(await searchTerms(db)).toEqual([
      "Frontend Developer",
      "React Developer",
      "Data Analyst",
    ]);
  });
});
