import { Card, Notice, PageHeader, buttonClass } from "@/components/ui";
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

      <Card>
        <form
          action="/api/resume"
          method="post"
          encType="multipart/form-data"
          className="grid gap-4"
        >
          <label className="grid gap-2 text-sm text-ink-muted">
            Resume file
            <input
              type="file"
              name="resume"
              required
              accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              className="text-sm text-ink-subtle file:mr-4 file:rounded-lg file:border-0 file:bg-surface-3 file:px-4 file:py-2 file:text-sm file:text-ink"
            />
          </label>
          <p className="text-xs text-ink-tertiary">PDF or .docx, up to 5 MB.</p>
          <div>
            <button type="submit" className={buttonClass}>
              {current?.resumeKey ? "Replace resume" : "Upload resume"}
            </button>
          </div>
        </form>
      </Card>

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
              {current.parseMethod === "ai" ? "AI" : "Basic rules (no OpenAI key is set)"}
            </dd>
          </dl>
        </Card>
      ) : null}
    </>
  );
}
