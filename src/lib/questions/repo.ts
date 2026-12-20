import { and, eq, like, notInArray } from "drizzle-orm";

import type { Db } from "@/lib/db";
import { answers } from "@/lib/db/schema";

import { QUESTIONS } from "./definitions";

/** Every saved answer, questionnaire and later ones alike, by key. */
export async function getAnswers(db: Db, userId: string): Promise<Record<string, string>> {
  const rows = await db.select().from(answers).where(eq(answers.userId, userId));
  return Object.fromEntries(rows.map((row) => [row.key, row.answer]));
}

/** Replaces the questionnaire answers. Answers given later to parked questions are untouched. */
export async function saveQuestionnaire(
  db: Db,
  values: Record<string, string>,
  userId: string,
): Promise<void> {
  const now = new Date();
  const keys = Object.keys(values);

  for (const question of QUESTIONS) {
    const answer = values[question.key];
    if (answer === undefined) continue;

    await db
      .insert(answers)
      .values({
        userId,
        key: question.key,
        question: question.label,
        answer,
        source: "questionnaire",
      })
      .onConflictDoUpdate({
        target: [answers.userId, answers.key],
        set: { answer, question: question.label, updatedAt: now },
      });
  }

  // An answer that was cleared in the form is removed, so it stops being used.
  await db
    .delete(answers)
    .where(
      and(
        eq(answers.userId, userId),
        eq(answers.source, "questionnaire"),
        keys.length > 0 ? notInArray(answers.key, keys) : undefined,
      ),
    );
}

/** Saves an answer the user gave to a question a form asked. It is reused on every later form that asks the same thing. */
export async function saveLaterAnswer(
  db: Db,
  key: string,
  question: string,
  answer: string,
  userId: string,
): Promise<void> {
  await db
    .insert(answers)
    .values({ userId, key, question, answer, source: "later" })
    .onConflictDoUpdate({
      target: [answers.userId, answers.key],
      set: { answer, question, updatedAt: new Date() },
    });
}

export async function listLaterAnswers(db: Db, userId: string) {
  return db
    .select()
    .from(answers)
    .where(and(eq(answers.userId, userId), eq(answers.source, "later"), like(answers.key, "q:%")))
    .orderBy(answers.question);
}

export async function deleteLaterAnswer(db: Db, id: string, userId: string): Promise<void> {
  await db
    .delete(answers)
    .where(and(eq(answers.id, id), eq(answers.userId, userId), eq(answers.source, "later")));
}

/**
 * Sets only the job titles to search for, leaving every other answer as it is. Used by
 * "Use these roles" on the profile page. Titles are trimmed, deduplicated and comma-joined.
 */
export async function setTargetRoles(db: Db, roles: string[], userId: string): Promise<string> {
  const seen = new Set<string>();
  const answer = roles
    .map((role) => role.replace(/,/g, " ").trim())
    .filter((role) => role && !seen.has(role.toLowerCase()) && seen.add(role.toLowerCase()))
    .join(", ");
  const label =
    QUESTIONS.find((question) => question.key === "target_roles")?.label ?? "Job titles you want";
  if (!answer) return "";

  await db
    .insert(answers)
    .values({ userId, key: "target_roles", question: label, answer, source: "questionnaire" })
    .onConflictDoUpdate({
      target: [answers.userId, answers.key],
      set: { answer, question: label, updatedAt: new Date() },
    });
  return answer;
}
