import { and, eq, inArray } from "drizzle-orm";

import type { Db } from "@/lib/db";
import { DEFAULT_USER_ID, applicationAnswers, applications } from "@/lib/db/schema";
import { saveLaterAnswer } from "@/lib/questions/repo";

import { isJobSpecific, laterAnswerKey, norm } from "./normalize";
import type { ParkReason } from "./types";

const NO_RETRY: ParkReason = "submit_unconfirmed";

/** Parked for a reason the user settles by answering a question. */
const ANSWERABLE: ParkReason[] = ["risky_question", "no_matching_option", "needs_ai"];

export const isAnswerable = (reason: string | null) => ANSWERABLE.includes(reason as ParkReason);

/** The required questions on a parked application that still have no answer. */
export async function openQuestions(db: Db, applicationId: string) {
  const rows = await db
    .select()
    .from(applicationAnswers)
    .where(
      and(
        eq(applicationAnswers.applicationId, applicationId),
        eq(applicationAnswers.required, true),
      ),
    )
    .orderBy(applicationAnswers.createdAt, applicationAnswers.id);

  return rows.filter((row) => row.answer === null && row.fieldType !== "file");
}

export type AnswerOutcome = { ok: true; requeued: number } | { ok: false; error: string };

/**
 * Saves the user's answers to a parked application's open questions, then puts back in the
 * queue every parked application that was waiting on one of those same questions.
 */
export async function answerParked(
  db: Db,
  applicationId: string,
  given: Record<string, string>,
  userId = DEFAULT_USER_ID,
): Promise<AnswerOutcome> {
  const [application] = await db
    .select()
    .from(applications)
    .where(and(eq(applications.id, applicationId), eq(applications.userId, userId)));
  if (!application || application.status !== "parked")
    return { ok: false, error: "This application is not waiting for an answer." };

  const open = await openQuestions(db, applicationId);
  const answered: string[] = [];

  for (const question of open) {
    const answer = (given[question.id] ?? "").trim().slice(0, 4000);
    if (!answer) continue;

    if (question.options && !question.options.some((option) => norm(option) === norm(answer))) {
      return {
        ok: false,
        error: `"${answer}" is not one of the choices for: ${question.question}`,
      };
    }
    await saveLaterAnswer(
      db,
      laterAnswerKey(question.question, application.jobId),
      question.question,
      answer,
      userId,
    );
    answered.push(question.question);
  }

  if (answered.length === 0) return { ok: false, error: "Answer at least one question." };

  // Other parked applications stuck on the same question can now go ahead too.
  const waiting = await db
    .select({ id: applications.id, question: applications.parkQuestion })
    .from(applications)
    .where(and(eq(applications.userId, userId), eq(applications.status, "parked")));
  // An answer about one particular job settles nothing for the others.
  const shared = new Set(
    answered
      .filter((question) => !isJobSpecific(question))
      .map((question) => laterAnswerKey(question)),
  );
  const ids = waiting
    .filter(
      (row) =>
        row.id === applicationId ||
        (row.question !== null &&
          !isJobSpecific(row.question) &&
          shared.has(laterAnswerKey(row.question))),
    )
    .map((row) => row.id);

  await requeue(db, ids);
  return { ok: true, requeued: ids.length };
}

async function requeue(db: Db, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  await db
    .update(applications)
    .set({ status: "queued", parkReason: null, parkQuestion: null, updatedAt: new Date() })
    .where(inArray(applications.id, ids));
}

/** Puts one parked or failed application back in the queue, to be planned and filled afresh. */
export async function retryApplication(
  db: Db,
  applicationId: string,
  userId = DEFAULT_USER_ID,
): Promise<boolean> {
  const [application] = await db
    .select({ id: applications.id, parkReason: applications.parkReason })
    .from(applications)
    .where(
      and(
        eq(applications.id, applicationId),
        eq(applications.userId, userId),
        inArray(applications.status, ["parked", "failed"]),
      ),
    );
  // Submit may already have gone through. Trying again could send a second application.
  if (!application || application.parkReason === NO_RETRY) return false;

  await requeue(db, [application.id]);
  return true;
}
