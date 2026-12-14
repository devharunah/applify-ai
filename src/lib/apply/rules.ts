import { COUNTRY_NAMES, countriesIn } from "@/lib/match/filters";
import { PREFER_NOT_TO_SAY } from "@/lib/questions/definitions";

import { norm, pickDecline, pickExact, pickOption, pickYesNo } from "./normalize";
import type { AnswerSource, FieldClass, FormField, ParkReason, PlanContext } from "./types";

/**
 * What a rule decided for one field.
 * - `answer`: fill it in with this value.
 * - `blank`: leave it empty (only ever used for optional fields).
 * - `park`: this field cannot be answered truthfully; if it is required the job is parked.
 */
export type Decision =
  | { kind: "answer"; classification: FieldClass; value: string | string[]; source: AnswerSource }
  | { kind: "park"; classification: FieldClass; reason: ParkReason }
  | { kind: "blank"; classification: FieldClass };

type Rule = (field: FormField, label: string, context: PlanContext) => Decision | null;

const known = (value: string | string[], source: AnswerSource): Decision => ({
  kind: "answer",
  classification: "known",
  value,
  source,
});
const risky: Decision = { kind: "park", classification: "risky", reason: "risky_question" };
const noOption: Decision = { kind: "park", classification: "known", reason: "no_matching_option" };

const hasOptions = (field: FormField) => (field.options?.length ?? 0) > 0;

/** Answers a yes/no question, as text or by choosing the matching option. */
function yesNo(field: FormField, yes: boolean, source: AnswerSource): Decision {
  if (!hasOptions(field)) return known(yes ? "Yes" : "No", source);
  const option = pickYesNo(field.options ?? [], yes);
  return option ? known(option, source) : noOption;
}

/** A plain-text answer, or the option that says the same thing. */
function textOrOption(
  field: FormField,
  value: string | null | undefined,
  source: AnswerSource,
): Decision | null {
  if (!value) return null;
  if (!hasOptions(field)) return known(value, source);
  const option = pickExact(field.options ?? [], value);
  return option ? known(option, source) : noOption;
}

const list = (value: string | undefined) =>
  (value ?? "")
    .split(/[\n,]/)
    .map((item) => item.trim())
    .filter(Boolean);

const firstName = (name: string | null) => name?.trim().split(/\s+/)[0] ?? null;
const lastName = (name: string | null) => name?.trim().split(/\s+/).slice(1).join(" ") || null;

function linkFor(context: PlanContext, answerKey: string, host: RegExp): string | null {
  const fromAnswers = context.answers[answerKey];
  if (fromAnswers) return fromAnswers;
  return context.profile.links.find((link) => host.test(link)) ?? null;
}

/** The countries the user said they can legally work in, as canonical names. */
const workCountries = (context: PlanContext) =>
  countriesIn(list(context.answers["work_countries"]).join(", "));

/**
 * Questions that are legal or factual and that a resume cannot settle. These always win:
 * no later rule, and no AI, may answer them. Only the user can, from the parked list.
 */
const RISKY_PATTERNS: RegExp[] = [
  /security clearance|clearance level|\bcleared\b/,
  /\blicen[cs]e[ds]?\b|\bregistration number\b|\bbar admission\b/,
  /convicted|conviction|criminal|felony|misdemeanou?r|arrest/,
  /\b(\d+\+?|how many|number of|minimum of) years\b.*\b(with|in|of|using)\b/,
  /years of (experience|expertise) (with|in|using|as)\b/,
  /citizen(ship)?\b|national(ity)? id|passport|social security|\bssn\b|date of birth|\bdob\b|\bage\b/,
  /(type|status|class|category) of (your )?visa|visa (type|status|category)|immigration status|work permit (type|number)/,
  /(current|previous|last|present) (salary|compensation|pay|ctc)|salary history/,
  /non compete|noncompete|non solicit|restrictive covenant/,
  /relative|family member|related to (anyone|an employee)|conflict of interest/,
  /government (official|employee)|politically exposed|public official/,
  /export control|\bitar\b|\bear\b regulations/,
  /drug (test|screen)|medical (exam|condition)|vaccinat/,
  /\bgpa\b|grade point/,
  /certif(y|ied|ication)\b/,
  /dismissed|terminated|disciplinary|fired from/,
];

const DEMOGRAPHIC =
  /\bgender\b|\bsex\b|pronoun|\brace\b|ethnic|hispanic|latino|veteran|disab|sexual orientation|lgbt|transgender|military status/;

const demographicKey = (label: string): string | null => {
  if (/veteran|military/.test(label)) return "veteran_status";
  if (/disab/.test(label)) return "disability_status";
  if (/\brace\b|ethnic|hispanic|latino/.test(label)) return "ethnicity";
  if (/\bgender\b|\bsex\b/.test(label)) return "gender";
  return null;
};

const demographic: Rule = (field, label, context) => {
  if (!DEMOGRAPHIC.test(label)) return null;

  const key = demographicKey(label);
  const saved = key ? context.answers[key] : undefined;

  if (saved && norm(saved) !== norm(PREFER_NOT_TO_SAY)) {
    if (!hasOptions(field))
      return { kind: "answer", classification: "demographic", value: saved, source: "answers" };
    const option = pickExact(field.options ?? [], saved);
    if (option)
      return { kind: "answer", classification: "demographic", value: option, source: "answers" };
  }

  // The default: decline. Use the form's own wording for it, or leave an optional field empty.
  const decline = hasOptions(field) ? pickDecline(field.options ?? []) : PREFER_NOT_TO_SAY;
  if (decline)
    return { kind: "answer", classification: "demographic", value: decline, source: "default" };
  return field.required
    ? { kind: "park", classification: "demographic", reason: "no_matching_option" }
    : { kind: "blank", classification: "demographic" };
};

const riskyRule: Rule = (_field, label) =>
  RISKY_PATTERNS.some((pattern) => pattern.test(label)) ? risky : null;

const consent: Rule = (field, label, context) => {
  if (
    !/privacy (policy|notice|statement)|data (protection|processing)|i (agree|acknowledge|consent|confirm|understand)|terms (and|&) conditions|candidate (privacy|notice)|gdpr/.test(
      label,
    )
  ) {
    return null;
  }
  if (context.answers["consent_privacy_notices"] !== "yes") {
    return { kind: "park", classification: "known", reason: "consent_not_given" };
  }
  if (field.type === "checkbox" && !hasOptions(field)) return known("true", "answers");
  const agree = pickOption(field.options ?? [], (option) =>
    /^(yes|i agree|agree|i acknowledge|acknowledge|i consent|i confirm|accept|i accept)/.test(
      option,
    ),
  );
  if (agree) return known(agree, "answers");
  return hasOptions(field) ? noOption : known("Yes", "answers");
};

const files: Rule = (field, label) => {
  if (field.type !== "file") return null;
  if (/resume|\bcv\b|curriculum vitae/.test(label)) return known("resume", "profile");
  // Cover letters and other uploads are not written in version 1.
  return field.required
    ? { kind: "park", classification: "draftable", reason: "unsupported_form" }
    : { kind: "blank", classification: "draftable" };
};

const identity: Rule = (field, label, context) => {
  const { profile } = context;
  if (/^(legal )?first name|given name|preferred (first )?name|^forename/.test(label))
    return textOrOption(field, firstName(profile.fullName), "profile");
  if (/^(legal )?last name|surname|family name/.test(label))
    return textOrOption(field, lastName(profile.fullName), "profile");
  if (/^(full |legal |your )?name$|^full legal name/.test(label))
    return textOrOption(field, profile.fullName, "profile");
  if (/e ?mail/.test(label)) return textOrOption(field, profile.email, "profile");
  if (/phone|mobile|telephone/.test(label)) return textOrOption(field, profile.phone, "profile");
  return null;
};

const links: Rule = (field, label, context) => {
  if (hasOptions(field)) return null;
  if (/linkedin/.test(label))
    return textOrOption(field, linkFor(context, "linkedin_url", /linkedin\.com/i), "answers");
  if (/github/.test(label))
    return textOrOption(field, linkFor(context, "github_url", /github\.com/i), "answers");
  if (/portfolio|website|personal (site|url)|other (url|link)/.test(label))
    return textOrOption(field, context.answers["portfolio_url"], "answers");
  return null;
};

/**
 * "Will you need visa sponsorship?" is answered in the questionnaire. It is checked before the
 * risky patterns, because the usual wording ("...employment visa status") looks like one of them.
 */
const sponsorship: Rule = (field, label, context) => {
  if (!/sponsor/.test(label)) return null;
  const answer = context.answers["needs_sponsorship"];
  return answer ? yesNo(field, answer === "yes", "answers") : null;
};

const eligibility: Rule = (field, label, context) => {
  if (
    /(authori[sz]ed|eligible|legally (able|permitted|entitled)|right) to work|work authori[sz]ation|legal right to work/.test(
      label,
    )
  ) {
    const allowed = workCountries(context);
    if (allowed.size === 0) return null;

    // Which country is the question about? One named in the question itself, else the job's.
    const inQuestion = countriesIn(label);
    const asked = inQuestion.size > 0 ? inQuestion : countriesIn(context.job.location ?? "");
    if (asked.size === 0) return risky;

    return yesNo(
      field,
      [...asked].every((country) => allowed.has(country)),
      "answers",
    );
  }

  return null;
};

const place: Rule = (field, label, context) => {
  const allowed = workCountries(context);

  if (
    /countr(y|ies) (you )?(anticipate|plan|intend|wish|want|expect) (to )?work|where (do|would) you (want|plan|intend) to work/.test(
      label,
    )
  ) {
    const jobCountries = countriesIn(context.job.location ?? "");
    const wanted = [...allowed].filter(
      (country) => jobCountries.size === 0 || jobCountries.has(country),
    );
    const options = wanted
      .map((country) =>
        pickOption(
          field.options ?? [],
          (option) => COUNTRY_NAMES[country]?.some((name) => option === norm(name)) ?? false,
        ),
      )
      .filter((option): option is string => option !== null);
    if (options.length === 0) return hasOptions(field) ? noOption : null;
    return known(field.type === "multiselect" ? options : (options[0] ?? ""), "answers");
  }

  if (
    /country.*(reside|residence|live|located|based)|(reside|live|located|based).*country|^country$|current country/.test(
      label,
    )
  ) {
    const [country] = countriesIn(context.profile.location ?? "");
    if (!country) return null;
    if (!hasOptions(field))
      return known(context.profile.location?.split(",").pop()?.trim() ?? country, "profile");
    const option = pickOption(
      field.options ?? [],
      (candidate) => COUNTRY_NAMES[country]?.some((name) => candidate === norm(name)) ?? false,
    );
    return option ? known(option, "profile") : noOption;
  }

  if (
    /^(current )?(location|city)|where are you (currently )?(located|based)|city (and|&) (state|country)|current location|where (do|will|would) you (plan|intend|expect) (on |to )?work(ing)? from/.test(
      label,
    ) &&
    !hasOptions(field)
  ) {
    return textOrOption(field, context.profile.location, "profile");
  }

  if (/relocat/.test(label)) {
    const answer = context.answers["willing_to_relocate"];
    return answer ? yesNo(field, answer === "yes", "answers") : null;
  }
  if (/travel/.test(label)) {
    const answer = context.answers["willing_to_travel"];
    return answer ? yesNo(field, answer === "yes", "answers") : null;
  }

  return null;
};

const work: Rule = (field, label, context) => {
  const latest = context.profile.roles[0];

  if (
    /(worked|employed|employee|work) (for|by|at|with|of) .*(before|previously|ever|past|former)|(previously|ever|formerly) (been )?(employed|worked|work)|former employee|(applied|interviewed) (to|at|with|for) .*(before|previously|past)|previously applied/.test(
      label,
    )
  ) {
    const before = list(context.answers["previous_employers_applied"]).map(norm);
    const company = norm(context.job.companyName);
    return yesNo(
      field,
      before.some((name) => name === company || company.includes(name)),
      "answers",
    );
  }

  if (
    /(current|most recent|present|previous) (employer|company)|current or previous employer/.test(
      label,
    )
  )
    return textOrOption(field, latest?.employer, "profile");
  if (
    /(current|most recent|present) (job )?(title|role|position)|current or previous (job )?title/.test(
      label,
    )
  )
    return textOrOption(field, latest?.title, "profile");

  if (
    /^(total )?years of (professional |relevant |work )?experience\??$|how many years of (professional |work |total )?experience do you have\??$/.test(
      label,
    )
  ) {
    const years = context.profile.yearsOfExperience;
    return years === null || hasOptions(field) ? null : known(String(years), "profile");
  }

  if (
    /(salary|compensation|pay) (expectation|requirement|range)|expected (salary|compensation|pay)|desired (salary|compensation|pay)/.test(
      label,
    )
  ) {
    return hasOptions(field)
      ? null
      : textOrOption(field, context.answers["expected_salary_answer"], "answers");
  }

  if (
    /notice period|when (can|could|would) you (start|begin|join)|earliest start|available to start|start date|availability/.test(
      label,
    )
  ) {
    return hasOptions(field)
      ? null
      : textOrOption(field, context.answers["notice_period"], "answers");
  }

  if (
    /(18|eighteen) (years )?(of age )?or (older|over)|at least 18|over (the age of )?18|legal (working )?age/.test(
      label,
    )
  ) {
    const answer = context.answers["over_18"];
    return answer ? yesNo(field, answer === "yes", "answers") : null;
  }

  if (/background (check|screen|verification)|reference check/.test(label)) {
    const answer = context.answers["background_check_ok"];
    return answer ? yesNo(field, answer === "yes", "answers") : null;
  }

  if (
    /how (did )?you (first )?(hear|heard|find|found|learn|learned)|where did you (hear|find|learn)|source of application|referr(al|ed) source/.test(
      label,
    )
  ) {
    // True by construction: the app found the job on the company's own careers page.
    if (!hasOptions(field)) return known("Company careers page", "default");
    const option = pickOption(field.options ?? [], (candidate) =>
      /career|company (web)?site|website|job board|other/.test(candidate),
    );
    return option ? known(option, "default") : null;
  }

  return null;
};

/** "Which languages do you speak?" with tick boxes: tick the ones the resume lists. */
const languages: Rule = (field, label, context) => {
  if (!/language/.test(label) || !hasOptions(field) || /programming|coding/.test(label))
    return null;

  const spoken = context.profile.languages
    .map((language) => norm(language).split(" ")[0] ?? "")
    .filter(Boolean);
  const matches = (field.options ?? []).filter((option) =>
    spoken.some((language) => norm(option).split(" ").includes(language)),
  );
  if (matches.length === 0) return null;

  return known(field.type === "multiselect" ? matches : (matches[0] ?? ""), "profile");
};

/** Rules in the order they are tried. The first one with an opinion wins. */
export const RULES: Rule[] = [
  demographic,
  sponsorship,
  riskyRule,
  consent,
  files,
  identity,
  links,
  eligibility,
  place,
  work,
  languages,
];

export function applyRules(field: FormField, context: PlanContext): Decision | null {
  const label = norm(field.label);
  for (const rule of RULES) {
    const decision = rule(field, label, context);
    if (decision) return decision;
  }
  return null;
}
