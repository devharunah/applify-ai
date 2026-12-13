/** @jest-environment node */
import { eq } from "drizzle-orm";

import { createLocalDb } from "../local";
import { answers, applications, companies, jobs } from "../schema";

describe("database schema", () => {
  it("applies every migration and round-trips a row", async () => {
    const db = await createLocalDb();

    await db.insert(answers).values({
      key: "needs_sponsorship",
      question: "Will you need visa sponsorship?",
      answer: "no",
    });

    const rows = await db.select().from(answers).where(eq(answers.key, "needs_sponsorship"));

    expect(rows).toHaveLength(1);
    expect(rows[0]?.answer).toBe("no");
    expect(rows[0]?.userId).toBe("default");
    expect(rows[0]?.source).toBe("questionnaire");
  });

  it("refuses a second application to the same job", async () => {
    const db = await createLocalDb();

    const [company] = await db
      .insert(companies)
      .values({ platform: "greenhouse", boardToken: "example", name: "Example" })
      .returning();
    const [job] = await db
      .insert(jobs)
      .values({
        platform: "greenhouse",
        externalId: "1",
        companyId: company?.id ?? "",
        title: "Engineer",
        applyUrl: "https://example.com/jobs/1",
      })
      .returning();

    await db.insert(applications).values({ jobId: job?.id ?? "" });

    await expect(db.insert(applications).values({ jobId: job?.id ?? "" })).rejects.toThrow();
  });
});
