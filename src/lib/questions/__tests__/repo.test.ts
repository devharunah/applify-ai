import { createLocalDb } from "@/lib/db/local";
import { answers } from "@/lib/db/schema";

import { getAnswers, saveQuestionnaire } from "../repo";

/** The made-up signed-in person these tests act as. */
const USER = "user-a";

describe("questionnaire answers", () => {
  it("saves, updates and clears answers without touching later ones", async () => {
    const db = await createLocalDb();
    await db.insert(answers).values({
      userId: USER,
      key: "q:do you hold a forklift licence",
      question: "Do you hold a forklift licence?",
      answer: "No",
      source: "later",
    });

    await saveQuestionnaire(db, { needs_sponsorship: "no", notice_period: "One month" }, USER);
    await saveQuestionnaire(db, { needs_sponsorship: "yes" }, USER);

    expect(await getAnswers(db, USER)).toEqual({
      needs_sponsorship: "yes",
      "q:do you hold a forklift licence": "No",
    });
  });
});
