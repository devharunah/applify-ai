export type QuestionType = "text" | "multiline" | "yesno" | "select" | "number";

export interface Question {
  /** Stable key stored in the `answers` table. Never rename one: saved answers hang off it. */
  key: string;
  group: string;
  label: string;
  type: QuestionType;
  hint?: string;
  options?: string[];
  /** Pre-filled the first time the form is shown. */
  defaultValue?: string;
  required?: boolean;
  min?: number;
  max?: number;
}

export const PREFER_NOT_TO_SAY = "Prefer not to say";

/**
 * Everything the app asks, once. These are the questions application forms ask most often that a
 * resume does not answer. See docs/02-product-requirements.md, section 4.
 */
export const QUESTIONS: Question[] = [
  {
    key: "work_countries",
    group: "Work eligibility",
    label: "Countries where you can legally work",
    type: "text",
    hint: "Separate with commas, for example: Kenya, Uganda.",
    required: true,
  },
  {
    key: "needs_sponsorship",
    group: "Work eligibility",
    label: "Do you need visa sponsorship, now or later?",
    type: "yesno",
    required: true,
  },

  {
    key: "preferred_locations",
    group: "Location",
    label: "Cities or countries you want to work in",
    type: "text",
    hint: "Optional. An office job must name one of these or a country you can work in.",
  },
  {
    key: "work_mode",
    group: "Location",
    label: "Remote, hybrid or on-site?",
    type: "select",
    options: ["Any", "Remote only", "Hybrid", "On-site"],
    defaultValue: "Any",
    required: true,
  },
  {
    key: "willing_to_relocate",
    group: "Location",
    label: "Would you relocate for a job?",
    type: "yesno",
    defaultValue: "no",
  },
  {
    key: "willing_to_travel",
    group: "Location",
    label: "Are you willing to travel for work?",
    type: "yesno",
    defaultValue: "yes",
  },

  {
    key: "target_roles",
    group: "Role",
    label: "Job titles you want",
    type: "text",
    hint: "Separate with commas, for example: Software Engineer, Backend Engineer.",
    required: true,
  },
  {
    key: "employment_type",
    group: "Role",
    label: "Type of work",
    type: "select",
    options: ["Any", "Full-time", "Part-time", "Contract"],
    defaultValue: "Full-time",
  },

  {
    key: "min_salary",
    group: "Pay",
    label: "Lowest yearly salary you would accept",
    type: "number",
    hint: "Jobs that publish a lower top salary are skipped. Leave empty for no limit.",
    min: 0,
    max: 10_000_000,
  },
  { key: "salary_currency", group: "Pay", label: "Currency", type: "text", defaultValue: "USD" },
  {
    key: "expected_salary_answer",
    group: "Pay",
    label: "What to answer when a form asks your expected salary",
    type: "text",
    hint: 'For example "Negotiable" or a number.',
    defaultValue: "Negotiable",
  },

  {
    key: "notice_period",
    group: "Availability",
    label: "Notice period or earliest start date",
    type: "text",
    hint: 'For example "One month" or "Immediately".',
  },

  {
    key: "excluded_companies",
    group: "Exclusions",
    label: "Companies never to apply to",
    type: "multiline",
    hint: "One per line. Include your current employer.",
  },
  {
    key: "previous_employers_applied",
    group: "Exclusions",
    label: "Companies you have worked for or applied to before",
    type: "multiline",
    hint: 'One per line. Forms often ask "have you worked here before?"; anywhere not listed is answered "No".',
  },

  { key: "linkedin_url", group: "Links", label: "LinkedIn profile", type: "text" },
  { key: "portfolio_url", group: "Links", label: "Portfolio or website", type: "text" },
  { key: "github_url", group: "Links", label: "GitHub", type: "text" },

  {
    key: "over_18",
    group: "Standard questions",
    label: "Are you 18 or older?",
    type: "yesno",
    required: true,
  },
  {
    key: "consent_privacy_notices",
    group: "Standard questions",
    label: 'May the app tick "I have read the privacy notice" boxes on application forms for you?',
    type: "yesno",
    hint: "Most forms require this box. Unless you choose Yes, those jobs are set aside for you instead.",
  },
  {
    key: "background_check_ok",
    group: "Standard questions",
    label: "Do you agree to a background check if asked?",
    type: "yesno",
    defaultValue: "yes",
  },

  {
    key: "gender",
    group: "Optional demographics",
    label: "Gender",
    type: "text",
    defaultValue: PREFER_NOT_TO_SAY,
  },
  {
    key: "ethnicity",
    group: "Optional demographics",
    label: "Race or ethnicity",
    type: "text",
    defaultValue: PREFER_NOT_TO_SAY,
  },
  {
    key: "veteran_status",
    group: "Optional demographics",
    label: "Veteran status",
    type: "text",
    defaultValue: PREFER_NOT_TO_SAY,
  },
  {
    key: "disability_status",
    group: "Optional demographics",
    label: "Disability status",
    type: "text",
    defaultValue: PREFER_NOT_TO_SAY,
  },

  {
    key: "daily_limit",
    group: "Limits",
    label: "Most applications to send per day",
    type: "number",
    defaultValue: "15",
    min: 1,
    max: 50,
    required: true,
  },
  {
    key: "min_match_score",
    group: "Limits",
    label: "Lowest match score to apply to (0 to 100)",
    type: "number",
    defaultValue: "75",
    min: 0,
    max: 100,
    required: true,
  },
];

export const QUESTION_GROUPS = [...new Set(QUESTIONS.map((question) => question.group))];
