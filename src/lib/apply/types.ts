import type { Profile } from "@/lib/profile/schema";

/** `autocomplete` is a type-ahead box: text is typed, then a suggestion must be picked. */
export type FieldType =
  | "text"
  | "textarea"
  | "select"
  | "multiselect"
  | "checkbox"
  | "file"
  | "autocomplete";

/** One question on an application form, in the shape every job site is converted to. */
export interface FormField {
  /** The site's own name for the field, used to find it on the page. */
  id: string;
  label: string;
  type: FieldType;
  required: boolean;
  /** Visible choices, for select, multiselect and checkbox groups. */
  options?: string[];
}

export type FieldClass = "known" | "draftable" | "demographic" | "risky";

export type AnswerSource = "profile" | "answers" | "ai" | "default" | "none";

export interface PlannedField extends FormField {
  classification: FieldClass;
  /** What to enter. `null` means leave the field empty. For selects, the option text(s) to choose. */
  value: string | string[] | null;
  source: AnswerSource;
}

export type ParkReason =
  | "risky_question"
  | "no_matching_option"
  | "needs_ai"
  | "consent_not_given"
  | "captcha"
  | "login_wall"
  | "unexpected_page"
  | "unsupported_form"
  | "submit_unconfirmed"
  | "form_rejected";

export const PARK_REASON_LABELS: Record<ParkReason, string> = {
  risky_question: "A legal or factual question the app will not guess",
  no_matching_option: "None of the form's choices matched your answer",
  needs_ai: "An open question that needs AI to draft, and no OpenAI key is set",
  consent_not_given: "The form needs a consent you have not given the app",
  captcha: "The page showed a CAPTCHA, which the app never bypasses",
  login_wall: "The page asked for a login",
  unexpected_page: "The page did not look like an application form",
  unsupported_form: "The form has a field type the app cannot fill yet",
  submit_unconfirmed:
    "Submit was pressed but no confirmation appeared. Check with the employer before applying again",
  form_rejected: "The form refused the application and showed an error",
};

export interface FillPlan {
  status: "ready" | "parked";
  fields: PlannedField[];
  parkReason?: ParkReason;
  /** The exact question that caused the parking, shown to the user later. */
  parkQuestion?: string;
}

export interface PlanContext {
  profile: Profile;
  /** The answer bank: questionnaire answers plus answers given later to parked questions. */
  answers: Record<string, string>;
  job: {
    id?: string;
    title: string;
    companyName: string;
    location: string | null;
    description: string;
  };
}
