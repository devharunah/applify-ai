import { createLocalDb } from "@/lib/db/local";
import { answers } from "@/lib/db/schema";

import { getAnswers, saveQuestionnaire } from "../repo";

describe("questionnaire answers", () => {
  it("saves, updates and clears answers without touching later ones", async () => {
    const db = await createLocalDb();
    await db.insert(answers).values({
      key: "q:do you hold a forklift licence",
      question: "Do you hold a forklift licence?",
      answer: "No",
      source: "later",
    });

    await saveQuestionnaire(db, { needs_sponsorship: "no", notice_period: "One month" });
    await saveQuestionnaire(db, { needs_sponsorship: "yes" });

    expect(await getAnswers(db)).toEqual({
      needs_sponsorship: "yes",
      "q:do you hold a forklift licence": "No",
    });
  });
});
