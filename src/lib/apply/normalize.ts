/** Lowercase, no accents or punctuation: for comparing questions and options. */
export const norm = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/**
 * True when a question's answer depends on the job it is asked for ("...in the country in which
 * this job is located"). Such an answer is kept for that one job and never reused for another.
 */
export const isJobSpecific = (label: string) =>
  /\bthis (job|role|position|location|country|office|vacancy|opportunity)\b|\bthe (job|role|position) (is|will be) (located|based)\b|\b(for|to) which you are applying\b|\byou are applying (for|to)\b/.test(
    norm(label),
  );

/**
 * The answer-bank key for a question the user answered later. Same question, same key, unless
 * the question is about one particular job.
 */
export const laterAnswerKey = (label: string, jobId?: string) =>
  isJobSpecific(label)
    ? `q:${jobId ?? "unknown"}:${norm(label).slice(0, 200)}`
    : `q:${norm(label).slice(0, 200)}`;

const DECLINE =
  /prefer not|decline|do not wish|don t wish|not wish to|rather not|choose not|not to (say|answer|disclose|identify|specify)|not specified|no answer/;

export function pickOption(options: string[], test: (option: string) => boolean): string | null {
  return options.find((option) => test(norm(option))) ?? null;
}

export const pickYesNo = (options: string[], yes: boolean) =>
  pickOption(options, (option) =>
    yes ? /^(yes|true|y)\b/.test(option) : /^(no|false|n)\b/.test(option),
  );

export const pickDecline = (options: string[]) =>
  pickOption(options, (option) => DECLINE.test(option));

export const pickExact = (options: string[], wanted: string) =>
  pickOption(options, (option) => option === norm(wanted));
