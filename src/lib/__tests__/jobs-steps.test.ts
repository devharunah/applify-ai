import { listActivity } from "@/lib/activity";
import { createLocalDb } from "@/lib/db/local";

import { queueMessage, refreshMessage, scoreMessage, trackJobsButton } from "../jobs-steps";

describe("the Jobs page buttons on Activity", () => {
  it("shows a press as one line that ends with what it did", async () => {
    const db = await createLocalDb();
    let during: string | undefined;
    const result = await trackJobsButton(
      db,
      "user-a",
      "queue",
      "Queueing the best matches…",
      async () => {
        during = (await listActivity(db, "user-a"))[0]?.status;
        return { queued: 2 };
      },
      queueMessage,
    );

    expect(result).toEqual({ queued: 2 });
    expect(during).toBe("started");
    const feed = await listActivity(db, "user-a");
    expect(feed).toHaveLength(1);
    expect(feed[0]).toMatchObject({
      step: "queue",
      status: "done",
      message: "Queued 2 jobs for applying.",
    });
    expect(await listActivity(db, "user-b")).toEqual([]);
  });

  it("marks a press that broke as failed, and still reports the error", async () => {
    const db = await createLocalDb();
    await expect(
      trackJobsButton(
        db,
        "user-a",
        "score",
        "Scoring how well jobs fit you…",
        async () => {
          throw new Error("model down");
        },
        scoreMessage,
      ),
    ).rejects.toThrow("model down");
    expect((await listActivity(db, "user-a"))[0]).toMatchObject({
      status: "failed",
      message: "Scoring how well jobs fit you failed. Try again in a minute.",
    });
  });

  it("says what each button did in plain words", () => {
    expect(refreshMessage({ companies: 3, jobs: 8, removed: 0, failures: [] }, 4)).toBe(
      "Refreshed: 8 open jobs on company boards. 4 jobs passed your filters.",
    );
    expect(
      refreshMessage(
        { companies: 3, jobs: 1, removed: 0, failures: [{ company: "x", error: "404" }] },
        1,
      ),
    ).toBe(
      "Refreshed: 1 open job on company boards, 1 board could not be read this time. 1 job passed your filters.",
    );
    expect(scoreMessage({ scored: 40, remaining: 12, failed: 1 })).toBe(
      "Scored 40 jobs. 1 could not be scored. 12 still to score: press Score jobs again.",
    );
    expect(scoreMessage({ scored: 0, remaining: 0, failed: 0, blocked: "no_profile" })).toBe(
      "No resume yet, so nothing to score against.",
    );
    expect(queueMessage({ queued: 0 })).toBe("No new jobs scored high enough to apply to.");
    expect(queueMessage({ queued: 0, blocked: "questionnaire_incomplete" })).toBe(
      "Answer the questionnaire first, then jobs can be queued.",
    );
  });
});
