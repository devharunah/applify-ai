import { z } from "zod";

import { decodeEntities } from "@/lib/jobs/text";

import type { FieldType, FormField } from "./types";

const questionSchema = z.object({
  label: z.string(),
  required: z.boolean().nullish(),
  fields: z.array(
    z.object({
      name: z.string(),
      type: z.string(),
      values: z.array(z.object({ label: z.string() })).nullish(),
    }),
  ),
});

const jobSchema = z.object({
  questions: z.array(questionSchema),
  location_questions: z.array(questionSchema).nullish(),
  compliance: z.array(z.object({ questions: z.array(questionSchema).nullish() })).nullish(),
});

const TYPES: Record<string, FieldType> = {
  input_text: "text",
  input_file: "file",
  textarea: "textarea",
  multi_value_single_select: "select",
  multi_value_multi_select: "multiselect",
};

/** Greenhouse labels its equal-opportunity questions with code names. */
const COMPLIANCE_LABELS: Record<string, string> = {
  VeteranStatus: "Veteran status",
  DisabilityStatus: "Disability status",
  Gender: "Gender",
  Race: "Race / Ethnicity",
  HispanicEthnicity: "Are you Hispanic/Latino?",
};

export const greenhouseQuestionsUrl = (boardToken: string, jobId: string) =>
  `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(boardToken)}/jobs/${encodeURIComponent(jobId)}?questions=true`;

/** The form Greenhouse hosts itself. Every company's job has one, whatever their own site looks like. */
export const greenhouseFormUrl = (boardToken: string, jobId: string) =>
  `https://job-boards.greenhouse.io/embed/job_app?for=${encodeURIComponent(boardToken)}&token=${encodeURIComponent(jobId)}`;

/** Converts Greenhouse's published question list into the common field shape. */
export function parseGreenhouseQuestions(json: unknown): FormField[] {
  const job = jobSchema.parse(json);
  const compliance = (job.compliance ?? []).flatMap((group) => group.questions ?? []);
  const fields: FormField[] = [];

  const add = (question: z.infer<typeof questionSchema>, override: Partial<FormField> = {}) => {
    // "Resume/CV" offers a file or pasted text. Take the file; otherwise the first input.
    const input =
      question.fields.find((field) => field.type === "input_file") ?? question.fields[0];
    // Hidden inputs (latitude, longitude) are set by the page itself.
    if (!input || input.type === "input_hidden") return;

    const label = decodeEntities(question.label).trim();
    const options = (input.values ?? []).map((value) => value.label.trim());

    fields.push({
      id: input.name,
      label: COMPLIANCE_LABELS[label] ?? label,
      // A type this app has never seen is kept as a file-like unknown, which the planner parks if required.
      type: TYPES[input.type] ?? "file",
      required: question.required === true,
      ...(options.length > 0 ? { options } : {}),
      ...override,
    });
  };

  for (const question of job.questions) add(question);

  // The location question is a type-ahead box with its own id on the page, and it brings a
  // required "Country" box with it that the published question list does not mention.
  for (const question of job.location_questions ?? []) {
    if (question.fields[0]?.name !== "location") continue;
    const required = question.required === true;
    fields.push({ id: "country", label: "Country", type: "autocomplete", required });
    add(question, { id: "candidate-location", type: "autocomplete" });
  }

  for (const question of compliance) add(question);

  return fields;
}
