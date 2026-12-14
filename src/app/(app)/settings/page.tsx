import {
  Badge,
  Card,
  Notice,
  PageHeader,
  buttonClass,
  inputClass,
  secondaryButtonClass,
} from "@/components/ui";
import { requireUser } from "@/lib/auth/current-user";
import { getDb } from "@/lib/db";
import { listLaterAnswers } from "@/lib/questions/repo";
import { isPaused, realSubmitEnabled } from "@/lib/settings";

export const dynamic = "force-dynamic";

export default async function SettingsPage({
  searchParams,
}: { searchParams: Promise<{ deleted?: string; error?: string }> }) {
  const { deleted, error } = await searchParams;
  const { id: userId } = await requireUser();
  const db = await getDb();
  const [paused, saved] = await Promise.all([isPaused(db, userId), listLaterAnswers(db, userId)]);
  const real = realSubmitEnabled();

  return (
    <>
      <PageHeader
        title="Settings"
        lead="Stop and start applying, see what is being reused, and remove your data."
      />

      {deleted ? <Notice tone="success">Everything about you has been deleted.</Notice> : null}
      {error ? <Notice tone="danger">{error}</Notice> : null}

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-medium text-ink">
              Applying{" "}
              <Badge tone={paused ? "warn" : "success"}>{paused ? "Paused" : "Running"}</Badge>
            </h2>
            <p className="mt-1 text-sm text-ink-muted">
              {paused
                ? "The worker is handed no new forms until you resume."
                : "The worker takes queued jobs, up to your daily limit."}
            </p>
          </div>
          <form action="/api/settings/pause" method="post">
            <input type="hidden" name="paused" value={paused ? "no" : "yes"} />
            <button type="submit" className={paused ? buttonClass : secondaryButtonClass}>
              {paused ? "Resume applying" : "Pause applying"}
            </button>
          </form>
        </div>
      </Card>

      <Card className="mt-4">
        <h2 className="text-base font-medium text-ink">
          Sending{" "}
          <Badge tone={real ? "danger" : "neutral"}>
            {real ? "Real submission ON" : "Dry-run"}
          </Badge>
        </h2>
        <p className="mt-1 text-sm text-ink-muted" data-testid="submit-mode">
          {real
            ? "This server allows real submission. Forms are sent to employers when the worker allows it too."
            : "Forms are filled and photographed, and submit is never pressed. Real submission needs ALLOW_REAL_SUBMIT=true on both the web app and the worker; it cannot be switched on from this page."}
        </p>
      </Card>

      <Card className="mt-4">
        <h2 className="mb-1 text-base font-medium text-ink">Answers you gave later</h2>
        <p className="mb-3 text-sm text-ink-muted">
          Reused whenever a form asks the same question.
        </p>
        {saved.length === 0 ? (
          <p className="text-sm text-ink-tertiary">None yet.</p>
        ) : (
          <ul className="divide-y divide-hairline" data-testid="later-answers">
            {saved.map((row) => (
              <li key={row.id} className="flex items-start justify-between gap-4 py-3 text-sm">
                <div>
                  <p className="text-ink-muted">{row.question}</p>
                  <p className="mt-0.5 text-ink">{row.answer}</p>
                </div>
                <form action="/api/settings/forget-answer" method="post">
                  <input type="hidden" name="id" value={row.id} />
                  <button type="submit" className="text-xs text-ink-subtle hover:text-danger">
                    Forget
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="mt-4">
        <h2 className="mb-1 text-base font-medium text-danger">Delete my data</h2>
        <p className="mb-4 text-sm text-ink-muted">
          Removes your resume, profile, every answer, every application and every screenshot. This
          cannot be undone. Applications already sent to employers are not withdrawn.
        </p>
        <form
          action="/api/settings/delete-data"
          method="post"
          className="flex flex-wrap items-end gap-3"
        >
          <label className="text-sm text-ink-muted">
            <span className="mb-1.5 block">Type DELETE to confirm</span>
            <input name="confirm" autoComplete="off" className={inputClass} />
          </label>
          <label className="flex items-center gap-2 pb-2 text-sm text-ink-muted">
            <input type="checkbox" name="account" value="yes" />
            Also delete my account
          </label>
          <button type="submit" className={secondaryButtonClass}>
            Delete everything
          </button>
        </form>
      </Card>
    </>
  );
}
