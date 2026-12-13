import { QUESTIONS, type Question } from "./definitions";

export interface QuestionnaireResult {
  /** Clean answers by key. Empty optional answers are left out. */
  answers: Record<string, string>;
  /** Problems by key, in plain words. */
  errors: Record<string, string>;
}

function clean(question: Question, raw: string): { value?: string; error?: string } {
  const value = raw.trim();

  if (!value) return question.required ? { error: "This one is needed." } : {};

  switch (question.type) {
    case "yesno":
      return value === "yes" || value === "no" ? { value } : { error: "Choose yes or no." };
    case "select":
      return question.options?.includes(value)
        ? { value }
        : { error: "Choose one of the options." };
    case "number": {
      const number = Number(value);
      const min = question.min ?? Number.NEGATIVE_INFINITY;
      const max = question.max ?? Number.POSITIVE_INFINITY;
      if (!Number.isFinite(number) || number < min || number > max) {
        return { error: `Enter a number from ${min} to ${max}.` };
      }
      return { value: String(Math.round(number)) };
    }
    default:
      return { value: value.slice(0, 2000) };
  }
}

/** Checks a submitted questionnaire. Unknown fields are ignored, never stored. */
export function validateQuestionnaire(input: Record<string, string>): QuestionnaireResult {
  const answers: Record<string, string> = {};
  const errors: Record<string, string> = {};

  for (const question of QUESTIONS) {
    const { value, error } = clean(question, input[question.key] ?? "");
    if (error) errors[question.key] = error;
    if (value !== undefined) answers[question.key] = value;
  }

  return { answers, errors };
}

/** True once every required question has an answer. Applying does not start before this. */
export function isQuestionnaireComplete(answers: Record<string, string>): boolean {
  return QUESTIONS.every((question) => !question.required || Boolean(answers[question.key]));
}
