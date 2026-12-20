import { readFileSync } from "node:fs";

import type { AiClient, StructuredRequest } from "@/lib/ai";
import type { Db } from "@/lib/db";
import { createLocalDb } from "@/lib/db/local";
import { FIXTURE_COMPANIES } from "@/lib/jobs/companies";
import type { FeedFetcher } from "@/lib/jobs/types";
import { saveResume } from "@/lib/profile/repo";
import { getAnswers, saveQuestionnaire } from "@/lib/questions/repo";
import { parseResumeOffline } from "@/lib/resume/offline";

import {
  ASSISTANT_SYSTEM_PROMPT,
  type AssistantEvent,
  type Decision,
  MAX_TOOL_CALLS,
  offlinePlan,
  runAssistant,
} from "../agent";
import { clearMessages, listMessages, saveMessage } from "../repo";
import { TOOL_NAMES } from "../tools";

const profile = parseResumeOffline(
  readFileSync("fixtures/sample-resume.txt", "utf8"),
  new Date("2026-12-14"),
);

const fetcher: FeedFetcher = async (url) => {
  const company = FIXTURE_COMPANIES.find((candidate) => url.includes(`/${candidate.boardToken}`));
  if (!company) throw new Error("Feed answered 404");
  return JSON.parse(readFileSync(`fixtures/feeds/${company.boardToken}.json`, "utf8"));
};

const none: Omit<Decision, "action" | "reply"> = {
  roles: null,
  workMode: null,
  workCountries: null,
  minScore: null,
  jobNumber: null,
  limit: null,
};

/** A fake model that plays back the given decisions in order, and remembers what it was told. */
function scripted(decisions: Partial<Decision>[]): AiClient & { seen: string[] } {
  const seen: string[] = [];
  let next = 0;
  return {
    seen,
    async structured<T>(request: StructuredRequest<T>) {
      seen.push(request.user);
      const decision = decisions[Math.min(next, decisions.length - 1)];
      next += 1;
      return request.schema.parse({ action: "reply", reply: "", ...none, ...decision });
    },
  };
}

async function setUp(userId = "user-a"): Promise<Db> {
  const db = await createLocalDb();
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
    },
    userId,
  );
  await saveResume(
    db,
    { resumeKey: `resumes/${userId}.pdf`, resumeFilename: "r.pdf", data: profile },
    userId,
  );
  return db;
}

const ctx = (db: Db, ai: AiClient | null, userId = "user-a") => ({
  db,
  userId,
  ai,
  fetcher,
  companies: FIXTURE_COMPANIES,
  discover: false,
});

describe("the assistant", () => {
  it("calls the tools the model picks, shows each as a step, then replies", async () => {
    const db = await setUp();
    const ai = scripted([
      { action: "update_search", workMode: "Remote only", workCountries: ["Uganda", "Kenya"] },
      { action: "find_jobs" },
      { action: "reply", reply: "Found some. Here are the best." },
    ]);
    const events: AssistantEvent[] = [];

    const reply = await runAssistant(
      ctx(db, ai),
      [],
      "Find me remote jobs open to Uganda",
      (event) => events.push(event),
    );

    expect(reply).toBe("Found some. Here are the best.");
    const finished = events.filter((event) => event.type === "step" && event.status !== "started");
    expect(finished.map((event) => event.type === "step" && event.tool)).toEqual([
      "update_search",
      "find_jobs",
    ]);
    expect(finished.every((event) => event.type === "step" && event.status === "done")).toBe(true);
    // find_jobs reports each pipeline step while it runs.
    expect(
      events.some(
        (event) => event.type === "step" && event.detail === "Scoring how well jobs fit you…",
      ),
    ).toBe(true);
    expect(events.at(-1)).toEqual({ type: "done" });

    const answers = await getAnswers(db, "user-a");
    expect(answers["work_mode"]).toBe("Remote only");
    expect(answers["work_countries"]).toBe("Uganda, Kenya");
    // The model is shown what the tools found before it replies.
    expect(ai.seen.at(-1)).toContain("tool find_jobs result:");
  });

  it(`stops after ${MAX_TOOL_CALLS} tool calls and makes the model reply`, async () => {
    const db = await setUp();
    const ai = scripted([{ action: "get_status", reply: "Stopped looping." }]);
    const events: AssistantEvent[] = [];

    const reply = await runAssistant(ctx(db, ai), [], "status?", (event) => events.push(event));

    const calls = events.filter((event) => event.type === "step" && event.status === "done");
    expect(calls).toHaveLength(MAX_TOOL_CALLS);
    expect(reply).toBe("Stopped looping.");
    expect(ai.seen.at(-1)).toContain("No more tools: reply now");
  });

  it("has no tool to send applications for real, answer parked questions or edit the profile", () => {
    expect([...TOOL_NAMES].sort()).toEqual(
      [
        "explain_job",
        "find_jobs",
        "get_status",
        "list_top_jobs",
        "queue_jobs",
        "start_applying",
        "update_search",
      ].sort(),
    );
    expect(ASSISTANT_SYSTEM_PROMPT).toContain("Settings");
    expect(ASSISTANT_SYSTEM_PROMPT).toContain("Never claim a skill");
  });

  it("acts only on the signed-in person's data", async () => {
    const db = await setUp("user-a");
    await saveQuestionnaire(db, { target_roles: "Nurse", work_mode: "Any" }, "user-b");
    const ai = scripted([
      { action: "update_search", roles: ["Data Analyst"] },
      { action: "reply", reply: "Saved." },
    ]);

    await runAssistant(ctx(db, ai, "user-a"), [], "Search for data analyst jobs", () => {});

    expect((await getAnswers(db, "user-a"))["target_roles"]).toBe("Data Analyst");
    expect((await getAnswers(db, "user-b"))["target_roles"]).toBe("Nurse");
  });

  it("works on a few phrases without an AI key", async () => {
    expect(offlinePlan("find me jobs")).toEqual(["find_jobs", "list_top_jobs"]);
    expect(offlinePlan("apply to them")).toEqual(["queue_jobs", "start_applying"]);
    expect(offlinePlan("hello")).toEqual(["get_status"]);

    const db = await setUp();
    const events: AssistantEvent[] = [];
    const reply = await runAssistant(ctx(db, null), [], "show my best matches", (event) =>
      events.push(event),
    );
    expect(reply).toContain("No AI key is set");
    expect(events.some((event) => event.type === "step" && event.tool === "list_top_jobs")).toBe(
      true,
    );
  });

  it("a failing tool shows as a failed step and the chat carries on", async () => {
    const db = await setUp();
    const broken = {
      ...ctx(db, scripted([{ action: "find_jobs" }, { action: "reply", reply: "Sorry." }])),
    };
    broken.fetcher = async () => {
      throw new Error("down");
    };
    // Reading the boards survives a dead feed, so break the database lookup the step needs instead.
    const events: AssistantEvent[] = [];
    const reply = await runAssistant(
      {
        ...broken,
        db: {
          ...db,
          select: () => {
            throw new Error("db down");
          },
        } as unknown as Db,
      },
      [],
      "find jobs",
      (event) => events.push(event),
    );
    expect(reply).toBe("Sorry.");
    expect(events.some((event) => event.type === "step" && event.status === "failed")).toBe(true);
  });

  it("tries an unreadable answer once more, and after two keeps the steps already done", async () => {
    const db = await setUp();
    let calls = 0;
    const flaky: AiClient = {
      async structured<T>(request: StructuredRequest<T>) {
        calls += 1;
        if (calls === 1) return request.schema.parse({ action: "get_status", reply: "", ...none });
        throw new Error("Unexpected non-whitespace character after JSON");
      },
    };
    const events: AssistantEvent[] = [];
    const reply = await runAssistant(ctx(db, flaky), [], "how am I doing?", (event) =>
      events.push(event),
    );

    expect(calls).toBe(3);
    expect(reply).toContain("I did the steps above");
    expect(events.filter((event) => event.type === "step" && event.status === "done")).toHaveLength(
      1,
    );
    expect(events.at(-1)).toEqual({ type: "done" });
  });

  it("keeps each person's chat apart, and clears it", async () => {
    const db = await createLocalDb();
    await saveMessage(db, "user-a", { role: "user", content: "hi" });
    await saveMessage(db, "user-a", {
      role: "assistant",
      content: "hello",
      steps: [{ label: "Checking where things stand", status: "done" }],
    });
    await saveMessage(db, "user-b", { role: "user", content: "other" });

    const a = await listMessages(db, "user-a");
    expect(a.map((message) => message.content)).toEqual(["hi", "hello"]);
    expect(a[1]?.steps).toHaveLength(1);
    await clearMessages(db, "user-a");
    expect(await listMessages(db, "user-a")).toEqual([]);
    expect(await listMessages(db, "user-b")).toHaveLength(1);
  });
});
