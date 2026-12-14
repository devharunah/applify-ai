import Link from "next/link";
import { notFound } from "next/navigation";

import { Badge, Card, Notice, PageHeader } from "@/components/ui";
import { STATUS_LABELS, getApplication, isUuid, reasonText } from "@/lib/apply/repo";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

const TONES = {
  submitted: "success",
  dry_run: "success",
  parked: "warn",
  failed: "danger",
  queued: "neutral",
  filling: "neutral",
} as const;

const CLASS_LABELS: Record<string, string> = {
  known: "From your details",
  draftable: "Written for this job",
  demographic: "Optional demographic",
  risky: "Not guessed",
};

const SOURCE_LABELS: Record<string, string> = {
  profile: "your resume",
  answers: "your answers",
  ai: "drafted by AI from your resume",
  default: "the app's default",
  none: "left empty",
};

export default async function ApplicationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();

  const application = await getApplication(await getDb(), id);
  if (!application) notFound();

  return (
    <>
      <p className="mb-4 text-sm">
        <Link href="/applications" className="text-ink-subtle hover:text-ink">
          ← All applications
        </Link>
      </p>
      <PageHeader
        title={application.title}
        lead={[application.companyName, application.location].filter(Boolean).join(" · ")}
      />

      <div className="mb-6 flex flex-wrap items-center gap-3 text-sm text-ink-subtle">
        <Badge tone={TONES[application.status]}>{STATUS_LABELS[application.status]}</Badge>
        {application.score !== null ? <span>Match {application.score}</span> : null}
        <a
          href={application.applyUrl}
          target="_blank"
          rel="noreferrer"
          className="text-primary hover:underline"
        >
          Open the job posting
        </a>
      </div>

      {application.status === "dry_run" ? (
        <Notice tone="success">
          Every answer below was typed into the form. Submit was not pressed, so nothing was sent.
        </Notice>
      ) : null}
      {application.parkReason ? (
        <Notice tone={application.status === "failed" ? "danger" : "warn"}>
          {reasonText(application.parkReason)}
          {application.parkQuestion ? <>: “{application.parkQuestion}”</> : null}
        </Notice>
      ) : null}

      <Card>
        <h2 className="mb-3 text-base font-medium text-ink">Answers</h2>
        {application.answers.length === 0 ? (
          <p className="text-sm text-ink-muted">The form has not been read yet.</p>
        ) : (
          <dl className="divide-y divide-hairline" data-testid="answer-log">
            {application.answers.map((answer) => (
              <div key={answer.id} className="py-3">
                <dt className="text-sm text-ink-muted">{answer.question}</dt>
                <dd className="mt-1 whitespace-pre-wrap text-sm text-ink">
                  {answer.answer ?? <span className="text-ink-tertiary">(left empty)</span>}
                </dd>
                <dd className="mt-1 text-xs text-ink-tertiary">
                  {CLASS_LABELS[answer.classification] ?? answer.classification} · from{" "}
                  {SOURCE_LABELS[answer.source] ?? answer.source}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </Card>

      {application.screenshotKey ? (
        <Card className="mt-4">
          <h2 className="mb-3 text-base font-medium text-ink">The form as the worker left it</h2>
          {/* eslint-disable-next-line @next/next/no-img-element -- a private file served by an authenticated route */}
          <img
            src={`/api/applications/${application.id}/screenshot`}
            alt="Screenshot of the filled application form"
            className="w-full rounded-lg border border-hairline"
          />
        </Card>
      ) : null}
    </>
  );
}
