import { SubmitButton } from "@/components/submit-button";
import { Card, Notice, PageHeader, buttonClass, inputClass } from "@/components/ui";
import { requireUser } from "@/lib/auth/current-user";
import { getDb } from "@/lib/db";
import { QUESTIONS, QUESTION_GROUPS, type Question } from "@/lib/questions/definitions";
import { getAnswers } from "@/lib/questions/repo";
import { isQuestionnaireComplete } from "@/lib/questions/validate";

export const dynamic = "force-dynamic";

function Control({ question, value }: { question: Question; value: string }) {
  if (question.type === "yesno") {
    return (
      <div className="flex gap-4">
        {["yes", "no"].map((option) => (
          <label key={option} className="flex items-center gap-2 text-sm text-ink">
            <input
              type="radio"
              name={question.key}
              value={option}
              defaultChecked={value === option}
            />
            {option === "yes" ? "Yes" : "No"}
          </label>
        ))}
      </div>
    );
  }

  if (question.type === "select") {
    return (
      <select name={question.key} defaultValue={value} className={inputClass}>
        {question.options?.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    );
  }

  if (question.type === "multiline") {
    return <textarea name={question.key} defaultValue={value} rows={3} className={inputClass} />;
  }

  return (
    <input
      type={question.type === "number" ? "number" : "text"}
      name={question.key}
      defaultValue={value}
      min={question.min}
      max={question.max}
      className={inputClass}
    />
  );
}

export default async function QuestionsPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; missing?: string }>;
}) {
  const { saved, missing } = await searchParams;
  const { id: userId } = await requireUser();
  const answers = await getAnswers(await getDb(), userId);
  const missingKeys = new Set(missing?.split(",") ?? []);
  const firstVisit = Object.keys(answers).length === 0;

  return (
    <>
      <PageHeader
        title="Answer once"
        lead="Application forms ask these again and again. Answer them here one time and the app reuses them. It will never stop to ask you mid-run."
      />

      {saved ? <Notice tone="success">Answers saved.</Notice> : null}
      {missingKeys.size > 0 ? (
        <Notice tone="danger">
          Saved, but {missingKeys.size} answer(s) still need attention. They are marked below.
        </Notice>
      ) : null}
      {!saved && missingKeys.size === 0 && !isQuestionnaireComplete(answers) ? (
        <Notice tone="neutral">
          Applying starts once the questions marked “needed” are answered.
        </Notice>
      ) : null}

      <form action="/api/questions" method="post" className="grid gap-4">
        {QUESTION_GROUPS.map((group) => (
          <Card key={group}>
            <h2 className="mb-4 text-base font-medium text-ink">{group}</h2>
            <div className="grid gap-5">
              {QUESTIONS.filter((question) => question.group === group).map((question) => (
                <fieldset key={question.key} className="grid gap-1.5">
                  <legend className="mb-1.5 text-sm text-ink-muted">
                    {question.label}
                    {question.required ? (
                      <span className="ml-2 text-xs text-ink-tertiary">needed</span>
                    ) : null}
                  </legend>
                  <Control
                    question={question}
                    value={
                      answers[question.key] ?? (firstVisit ? (question.defaultValue ?? "") : "")
                    }
                  />
                  {question.hint ? (
                    <p className="text-xs text-ink-tertiary">{question.hint}</p>
                  ) : null}
                  {missingKeys.has(question.key) ? (
                    <p className="text-xs text-danger" data-missing={question.key}>
                      This one needs a valid answer.
                    </p>
                  ) : null}
                </fieldset>
              ))}
            </div>
          </Card>
        ))}

        <div>
          <SubmitButton className={buttonClass} pendingLabel="Saving…">
            Save answers
          </SubmitButton>
        </div>
      </form>
    </>
  );
}
