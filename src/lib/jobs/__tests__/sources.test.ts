import { readFileSync } from "node:fs";

import { fetchCompanyJobs } from "../sources";
import { parseAshby } from "../sources/ashby";
import { parseGreenhouse } from "../sources/greenhouse";
import { parseLever } from "../sources/lever";
import { htmlToText } from "../text";

const feed = (name: string) => JSON.parse(readFileSync(`fixtures/feeds/${name}.json`, "utf8"));

describe("Greenhouse feed", () => {
  const jobs = parseGreenhouse(feed("example-gh"));

  it("decodes the double-encoded description into plain text", () => {
    expect(jobs[0]).toMatchObject({
      platform: "greenhouse",
      externalId: "1001",
      title: "Senior Backend Engineer",
      location: "Remote - Kenya",
      remote: true,
      applyUrl: "https://boards.example.com/example-gh/jobs/1001",
    });
    expect(jobs[0]?.description).toBe(
      "Build payment APIs in TypeScript, Node.js & PostgreSQL.\n\n- 5+ years of backend experience\n- Mentor other engineers",
    );
  });

  it("does not call an office job remote", () => {
    expect(jobs[2]).toMatchObject({ location: "San Francisco, CA", remote: false });
  });
});

describe("Lever feed", () => {
  const jobs = parseLever(feed("example-lever"));

  it("reads pay, remote flag and the lists inside the description", () => {
    expect(jobs[0]).toMatchObject({
      platform: "lever",
      remote: true,
      payMin: 90000,
      payMax: 120000,
      payCurrency: "USD",
      applyUrl: "https://jobs.example.com/example-lever/aaaa1111/apply",
    });
    expect(jobs[0]?.description).toContain("What you bring\n- 7+ years building web products");
  });

  it("builds the apply link when the feed leaves it out, and leaves pay empty", () => {
    expect(jobs[1]).toMatchObject({
      applyUrl: "https://jobs.example.com/example-lever/aaaa2222/apply",
      payMin: null,
      remote: false,
    });
  });
});

describe("Ashby feed", () => {
  const jobs = parseAshby(feed("example-ashby"));

  it("skips unlisted jobs", () => {
    expect(jobs.map((job) => job.title)).toEqual([
      "Backend Engineer",
      "Senior Full-Stack Engineer",
    ]);
  });

  it("takes yearly salary and ignores equity", () => {
    expect(jobs[1]).toMatchObject({
      payMin: 70000,
      payMax: 95000,
      payCurrency: "USD",
      remote: false,
    });
    expect(jobs[1]?.description).toBe(
      "React, Next.js and TypeScript on the front, Node.js behind.",
    );
    expect(jobs[1]?.applyUrl).toBe("https://jobs.example.org/example-ashby/bbbb0002/application");
  });
});

describe("fetchCompanyJobs", () => {
  it("drops a posting the feed lists twice", async () => {
    const jobs = await fetchCompanyJobs(
      { platform: "greenhouse", boardToken: "example-gh" },
      async () => feed("example-gh"),
    );

    expect(jobs.map((job) => job.externalId)).toEqual(["1001", "1002", "1003"]);
  });

  it("fails loudly when a feed changes shape", async () => {
    await expect(
      fetchCompanyJobs({ platform: "lever", boardToken: "x" }, async () => ({ not: "a list" })),
    ).rejects.toThrow();
  });
});

describe("htmlToText", () => {
  it("drops scripts and keeps list items readable", () => {
    expect(
      htmlToText("<script>alert(1)</script><p>Hi&nbsp;there</p><ul><li>One</li><li>Two</li></ul>"),
    ).toBe("Hi there\n\n- One\n- Two");
  });
});
