import { z } from "zod";

import type { AiClient } from "@/lib/ai";

import { laterAnswerKey, pickExact } from "./normalize";
import { type Decision, applyRules } from "./rules";
import type { FillPlan, FormField, ParkReason, PlanContext, PlannedField } from "./types";

export const draftSchema = z.object({
  answers: z.array(
    z.object({
      id: z.string(),
      /** False when the profile does not hold what the question asks for. */
      canAnswer: z.boolean(),
      answer: z.string(),
    }),
  ),
});

export const DRAFT_SYSTEM_PROMPT = `You write answers to open questions on a job application, for the candidate whose profile you are given.

Rules, in order of importance:
1. Use only facts in the profile. Never add a skill, tool, employer, qualification, number or length of experience that is not there.
2. If a question asks for a fact the profile does not hold (a date, a number, a licence, a yes/no about the candidate's circumstances), set canAnswer to false and answer to "". Do not guess.
3. Questions about motivation ("why this company", "why this role") can be answered: tie real experience from the profile to what the job description says.
4. Write in the first person, plain and specific. No flattery, no buzzwords. Two to five sentences unless the question asks for less.
5. A test, puzzle, coding task or challenge the employer has set is for the candidate to do themselves: set canAnswer to false.
6. Return one entry for every question id you were given.`;

/** An answer the user gave earlier to this exact question, for questions no rule could settle. */
function fromLaterAnswers(field: FormField, context: PlanContext): Decision | null {
  const saved = context.answers[laterAnswerKey(field.label, context.job.id)];
  if (!saved) return null;

  if ((field.options?.length ?? 0) > 0) {
    const option = pickExact(field.options ?? [], saved);
    return option
      ? { kind: "answer", classification: "known", value: option, source: "answers" }
      : { kind: "park", classification: "known", reason: "no_matching_option" };
  }
  return { kind: "answer", classification: "known", value: saved, source: "answers" };
}

const isOpenText = (field: FormField) =>
  (field.type === "text" || field.type === "textarea") && (field.options?.length ?? 0) === 0;

/**
 * Decides what goes in every field of one application form, before a browser is opened.
 * The result is either a complete set of answers, or a parked job with the question that stopped it.
 * A required field is never left empty and never guessed.
 */
export async function planApplication(
  fields: FormField[],
  context: PlanContext,
  ai: AiClient | null,
): Promise<FillPlan> {
  const planned: PlannedField[] = [];
  const toDraft: FormField[] = [];
  let park: { reason: ParkReason; question: string } | undefined;

  const parkOn = (field: FormField, reason: ParkReason) => {
    park ??= { reason, question: field.label };
  };

  for (const field of fields) {
    // Rules that know the answer go first. The user's later answers fill the gaps the rules leave.
    const ruled = applyRules(field, context);
    const decision = ruled?.kind === "answer" ? ruled : (fromLaterAnswers(field, context) ?? ruled);

    if (decision?.kind === "answer") {
      planned.push({
        ...field,
        classification: decision.classification,
        value: decision.value,
        source: decision.source,
      });
    } else if (decision?.kind === "blank") {
      planned.push({
        ...field,
        classification: decision.classification,
        value: null,
        source: "none",
      });
    } else if (decision?.kind === "park") {
      planned.push({
        ...field,
        classification: decision.classification,
        value: null,
        source: "none",
      });
      // An optional field that cannot be answered is simply left empty.
      if (field.required) parkOn(field, decision.reason);
    } else if (isOpenText(field)) {
      // No rule knows this question. Open text can be drafted from the profile.
      planned.push({ ...field, classification: "draftable", value: null, source: "none" });
      if (field.required) toDraft.push(field);
    } else {
      // An unknown multiple-choice question is a factual one: picking an option would be a guess.
      planned.push({ ...field, classification: "risky", value: null, source: "none" });
      if (field.required)
        parkOn(field, field.type === "file" ? "unsupported_form" : "risky_question");
    }
  }

  if (!park && toDraft.length > 0) {
    if (!ai) {
      parkOn(toDraft[0] as FormField, "needs_ai");
    } else {
      const drafted = await ai.structured({
        model: "smart",
        name: "application_answers",
        system: DRAFT_SYSTEM_PROMPT,
        user: JSON.stringify({
          profile: { ...context.profile, email: undefined, phone: undefined },
          job: { ...context.job, description: context.job.description.slice(0, 5000) },
          questions: toDraft.map((field) => ({ id: field.id, question: field.label })),
        }),
        schema: draftSchema,
      });

      for (const field of toDraft) {
        const draft = drafted.answers.find((entry) => entry.id === field.id);
        const index = planned.findIndex((entry) => entry.id === field.id);
        const existing = planned[index];
        if (!existing) continue;

        if (draft?.canAnswer && draft.answer.trim()) {
          planned[index] = { ...existing, value: draft.answer.trim(), source: "ai" };
        } else {
          planned[index] = { ...existing, classification: "risky" };
          parkOn(field, "risky_question");
        }
      }
    }
  }

  return park
    ? { status: "parked", fields: planned, parkReason: park.reason, parkQuestion: park.question }
    : { status: "ready", fields: planned };
}
