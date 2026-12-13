import { QUESTIONS } from "../definitions";
import { isQuestionnaireComplete, validateQuestionnaire } from "../validate";

const complete = {
  work_countries: "Kenya, Uganda",
  needs_sponsorship: "no",
  work_mode: "Remote only",
  target_roles: "Software Engineer",
  over_18: "yes",
  daily_limit: "10",
  min_match_score: "80",
};

describe("validateQuestionnaire", () => {
  it("accepts a complete set of answers", () => {
    const { answers, errors } = validateQuestionnaire(complete);

    expect(errors).toEqual({});
    expect(answers).toEqual(complete);
    expect(isQuestionnaireComplete(answers)).toBe(true);
  });

  it("names each required question that is missing", () => {
    const { errors, answers } = validateQuestionnaire({});

    expect(Object.keys(errors).sort()).toEqual(
      QUESTIONS.filter((question) => question.required)
        .map((question) => question.key)
        .sort(),
    );
    expect(isQuestionnaireComplete(answers)).toBe(false);
  });

  it("rejects values outside the allowed choices and ranges", () => {
    const { errors } = validateQuestionnaire({
      ...complete,
      needs_sponsorship: "maybe",
      work_mode: "On the moon",
      daily_limit: "500",
      min_match_score: "abc",
    });

    expect(Object.keys(errors).sort()).toEqual([
      "daily_limit",
      "min_match_score",
      "needs_sponsorship",
      "work_mode",
    ]);
  });

  it("ignores fields it does not know", () => {
    const { answers } = validateQuestionnaire({ ...complete, is_admin: "yes" });

    expect(answers).not.toHaveProperty("is_admin");
  });

  it("leaves out optional answers that were left empty", () => {
    const { answers } = validateQuestionnaire({ ...complete, notice_period: "   " });

    expect(answers).not.toHaveProperty("notice_period");
  });
});

describe("the question list", () => {
  it("has unique keys", () => {
    const keys = QUESTIONS.map((question) => question.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("defaults every demographic question to prefer not to say", () => {
    const demographics = QUESTIONS.filter((question) => question.group === "Optional demographics");

    expect(demographics.length).toBeGreaterThanOrEqual(4);
    for (const question of demographics) expect(question.defaultValue).toBe("Prefer not to say");
  });
});
