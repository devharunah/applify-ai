/** Lowercase, no accents or punctuation: for comparing questions and options. */
export const norm = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** The answer-bank key for a question the user answered later. Same question, same key. */
export const laterAnswerKey = (label: string) => `q:${norm(label).slice(0, 200)}`;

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
