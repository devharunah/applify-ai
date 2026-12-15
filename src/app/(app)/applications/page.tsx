import type { Route } from "next";
import Link from "next/link";

import { Badge, Card, Notice, PageHeader } from "@/components/ui";
import { statusCounts } from "@/lib/apply/queue";
import {
  type ApplicationStatus,
  STATUS_LABELS,
  listApplications,
  reasonText,
} from "@/lib/apply/repo";
import { requireUser } from "@/lib/auth/current-user";
import { getDb } from "@/lib/db";
import { isPaused, maySubmitFor } from "@/lib/settings";

export const dynamic = "force-dynamic";

const ORDER: ApplicationStatus[] = [
  "submitted",
  "dry_run",
  "parked",
  "queued",
  "filling",
  "failed",
];

const STATUS_TONES = {
  submitted: "success",
  dry_run: "success",
  parked: "warn",
  failed: "danger",
  queued: "neutral",
  filling: "neutral",
} as const;

const isStatus = (value: string | undefined): value is ApplicationStatus =>
  ORDER.includes(value as ApplicationStatus);

export default async function ApplicationsPage({
  searchParams,
}: { searchParams: Promise<{ status?: string }> }) {
  const { status } = await searchParams;
  const filter = isStatus(status) ? status : undefined;
  const { id: userId } = await requireUser();
  const db = await getDb();
  const [counts, rows, paused, sending] = await Promise.all([
    statusCounts(db, userId),
    listApplications(db, filter, userId),
    isPaused(db, userId),
    maySubmitFor(db, userId),
  ]);
  const total = Object.values(counts).reduce((sum, value) => sum + value, 0);

  return (
    <>
      <PageHeader
        title="Applications"
        lead="Every job the app has taken on, and exactly what happened to it."
      />

      {paused ? <Notice tone="warn">Applying is paused. Resume it in Settings.</Notice> : null}
      {sending ? (
        <Notice tone="danger">Real submission is ON: forms are sent to employers.</Notice>
      ) : (
        <Notice tone="neutral">
          Dry-run: forms are filled and photographed, never sent. Turn on sending in{" "}
          <Link href="/settings" className="text-primary hover:underline">
            Settings
          </Link>
          .
        </Notice>
      )}

      <div
        className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6"
        data-testid="status-counts"
      >
        {ORDER.map((key) => (
          <Link
            key={key}
            href={`/applications?status=${key}` as Route}
            className={`rounded-xl border p-4 hover:border-hairline-strong ${filter === key ? "border-primary bg-surface-2" : "border-hairline bg-surface-1"}`}
          >
            <p className="font-mono text-2xl font-semibold text-ink" data-status={key}>
              {counts[key] ?? 0}
            </p>
            <p className="mt-1 text-xs text-ink-subtle">{STATUS_LABELS[key]}</p>
          </Link>
        ))}
      </div>

      {filter ? (
        <p className="mb-4 text-sm text-ink-subtle">
          Showing: {STATUS_LABELS[filter]}.{" "}
          <Link href="/applications" className="text-primary hover:underline">
            Show all
          </Link>
        </p>
      ) : null}

      <Card>
        {rows.length === 0 ? (
          <p className="text-sm text-ink-muted">
            {total === 0 ? (
              <>
                Nothing here yet. Score some jobs and press Queue matches on the{" "}
                <Link href="/jobs" className="text-primary hover:underline">
                  Jobs page
                </Link>
                .
              </>
            ) : (
              "No applications with this status."
            )}
          </p>
        ) : (
          <ul className="divide-y divide-hairline" data-testid="applications">
            {rows.map((row) => (
              <li key={row.id} className="flex items-start gap-4 py-3.5">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-ink">
                    <Link href={`/applications/${row.id}`} className="hover:underline">
                      {row.title}
                    </Link>{" "}
                    <span className="font-normal text-ink-subtle">· {row.companyName}</span>
                  </p>
                  <p className="mt-0.5 text-xs text-ink-tertiary">
                    {[row.location, row.score !== null ? `Match ${row.score}` : null]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  {row.parkReason ? (
                    <p className="mt-1.5 text-sm text-ink-muted">
                      {reasonText(row.parkReason)}
                      {row.parkQuestion ? (
                        <span className="text-ink-subtle">: “{row.parkQuestion}”</span>
                      ) : null}
                    </p>
                  ) : null}
                </div>
                <div className="ml-auto shrink-0">
                  <Badge tone={STATUS_TONES[row.status]}>{STATUS_LABELS[row.status]}</Badge>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
