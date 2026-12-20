import { SubmitButton } from "@/components/submit-button";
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
import { isPaused, realSubmitEnabled, sendsForReal } from "@/lib/settings";

export const dynamic = "force-dynamic";

export default async function SettingsPage({
  searchParams,
}: { searchParams: Promise<{ deleted?: string; error?: string }> }) {
  const { deleted, error } = await searchParams;
  const { id: userId } = await requireUser();
  const db = await getDb();
  const [paused, saved, mine] = await Promise.all([
    isPaused(db, userId),
    listLaterAnswers(db, userId),
    sendsForReal(db, userId),
  ]);
  const real = realSubmitEnabled();
  const sending = real && mine;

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
            <SubmitButton
              className={paused ? buttonClass : secondaryButtonClass}
              pendingLabel={paused ? "Resuming…" : "Pausing…"}
            >
              {paused ? "Resume applying" : "Pause applying"}
            </SubmitButton>
          </form>
        </div>
      </Card>

      <Card className="mt-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="max-w-xl">
            <h2 className="text-base font-medium text-ink">
              Send applications to employers{" "}
              <Badge tone={sending ? "danger" : "neutral"}>{sending ? "On" : "Dry-run"}</Badge>
            </h2>
            <p className="mt-1 text-sm text-ink-muted" data-testid="submit-mode">
              {!real
                ? "Forms are filled and photographed, and submit is never pressed: real submission is switched off on this server."
                : sending
                  ? "Forms are filled, photographed and sent to employers. Submit is pressed once per job and never retried."
                  : "Forms are filled and photographed, and submit is never pressed. Turn this on to send them."}
            </p>
          </div>
          {real ? (
            <form action="/api/settings/send" method="post">
              <input type="hidden" name="send" value={mine ? "no" : "yes"} />
              <button
                type="submit"
                role="switch"
                aria-checked={mine}
                aria-label="Send applications to employers"
                className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors ${mine ? "border-danger bg-danger" : "border-hairline-strong bg-surface-3"}`}
              >
                <span
                  aria-hidden="true"
                  className={`inline-block h-5 w-5 rounded-full bg-ink shadow transition-transform ${mine ? "translate-x-6" : "translate-x-1"}`}
                />
              </button>
            </form>
          ) : null}
        </div>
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
                  <SubmitButton
                    className="inline-flex items-center text-xs text-ink-subtle hover:text-danger"
                    pendingLabel="Forgetting…"
                  >
                    Forget
                  </SubmitButton>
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
          <SubmitButton className={secondaryButtonClass} pendingLabel="Deleting…">
            Delete everything
          </SubmitButton>
        </form>
      </Card>
    </>
  );
}
