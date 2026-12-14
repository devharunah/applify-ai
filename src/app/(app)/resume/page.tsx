import { ResumeUploader } from "@/components/resume-uploader";
import { Card, Notice, PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth/current-user";
import { getDb } from "@/lib/db";
import { getProfile } from "@/lib/profile/repo";

export const dynamic = "force-dynamic";

export default async function ResumePage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  const { id: userId } = await requireUser();
  const current = await getProfile(await getDb(), userId);

  return (
    <>
      <PageHeader
        title="Your resume"
        lead="Upload one PDF or Word file. The app reads it to work out your skills and level."
      />

      {error ? <Notice tone="danger">{error}</Notice> : null}

      <ResumeUploader hasResume={Boolean(current?.resumeKey)} />

      {current?.resumeKey ? (
        <Card className="mt-4">
          <h2 className="text-sm font-medium text-ink">On file</h2>
          <p className="mt-1 text-sm text-ink-subtle">
            {current.resumeFilename} ·{" "}
            <a href="/api/resume" className="text-primary-hover hover:underline">
              View the stored file
            </a>
          </p>
          <dl className="mt-4 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[max-content_1fr]">
            <dt className="text-ink-tertiary">Name</dt>
            <dd className="text-ink">{current.data.fullName ?? "Not found"}</dd>
            <dt className="text-ink-tertiary">Level</dt>
            <dd className="text-ink">{current.data.seniority ?? "Not found"}</dd>
            <dt className="text-ink-tertiary">Skills found</dt>
            <dd className="text-ink">{current.data.skills.length}</dd>
            <dt className="text-ink-tertiary">Read by</dt>
            <dd className="text-ink">
              {current.parseMethod === "ai"
                ? "AI"
                : current.parseMethod === "ai_failed"
                  ? "Basic rules (the AI could not be reached)"
                  : "Basic rules (no OpenAI key is set)"}
            </dd>
          </dl>
        </Card>
      ) : null}
    </>
  );
}
