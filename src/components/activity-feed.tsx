"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { buttonClass, secondaryButtonClass } from "@/components/ui";

interface Entry {
  id: string;
  runId: string;
  step: string;
  status: "started" | "done" | "failed";
  message: string;
  shared: boolean;
  attention: boolean;
  at: string;
}

type Next = "discover" | "refresh" | "filter" | "score" | "queue" | null;

const QUICK_MS = 3_000;
const SLOW_MS = 30_000;

function StatusIcon({ status, attention }: { status: Entry["status"]; attention: boolean }) {
  if (status === "done" && attention) {
    return (
      <span
        aria-label="Needs you"
        className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-warn text-[10px] font-bold text-canvas"
      >
        !
      </span>
    );
  }
  if (status === "started") {
    return (
      <span
        aria-label="In progress"
        className="mt-0.5 inline-block h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-hairline-strong border-t-primary"
      />
    );
  }
  return (
    <span
      aria-label={status === "done" ? "Done" : "Failed"}
      className={`mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white ${
        status === "done" ? "bg-success" : "bg-danger"
      }`}
    >
      {status === "done" ? "✓" : "✕"}
    </span>
  );
}

const time = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    day: "numeric",
    month: "short",
  });

/** The timeline. Polls quickly while anything is running, slowly otherwise. Runs the pipeline a step at a time. */
export function ActivityFeed({
  initial,
  workerStartable,
}: { initial: Entry[]; workerStartable: boolean }) {
  const [entries, setEntries] = useState(initial);
  const [busy, setBusy] = useState(initial.some((entry) => entry.status === "started"));
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async () => {
    const response = await fetch("/api/activity", { cache: "no-store" }).catch(() => null);
    if (!response?.ok) return;
    const body = (await response.json()) as { entries: Entry[]; busy: boolean };
    setEntries(body.entries);
    setBusy(body.busy);
  }, []);

  useEffect(() => {
    const tick = async () => {
      await load();
      timer.current = setTimeout(tick, busy || running ? QUICK_MS : SLOW_MS);
    };
    timer.current = setTimeout(tick, busy || running ? QUICK_MS : SLOW_MS);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [busy, running, load]);

  async function runNow() {
    setRunning(true);
    setError(null);
    let request: { step: Next; runId?: string; round: number } = { step: "discover", round: 0 };
    try {
      while (request.step) {
        const response = await fetch("/api/pipeline/step", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(request),
        });
        const body = (await response.json()) as {
          runId: string;
          next?: Next;
          round?: number;
          error?: string;
        };
        await load();
        if (!response.ok) throw new Error(body.error ?? "That step failed.");
        request = { step: body.next ?? null, runId: body.runId, round: body.round ?? 0 };
      }
      await fetch("/api/applying/start", { method: "POST" });
      await load();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Something went wrong.");
    } finally {
      setRunning(false);
    }
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <button type="button" className={buttonClass} onClick={runNow} disabled={running}>
          {running ? "Running…" : "Run now"}
        </button>
        <button type="button" className={secondaryButtonClass} onClick={load}>
          Refresh
        </button>
        <p className="text-xs text-ink-tertiary">
          {workerStartable
            ? "Finds and scores jobs, queues the best, then starts filling forms."
            : "Finds and scores jobs and queues the best. Forms are filled at the next half hour."}
        </p>
      </div>
      {error ? (
        <p className="mb-3 text-sm text-danger" role="alert" data-testid="run-error">
          {error}
        </p>
      ) : null}

      {entries.length === 0 ? (
        <p className="text-sm text-ink-muted">Nothing yet. Press Run now to start.</p>
      ) : (
        <ol className="divide-y divide-hairline" data-testid="activity">
          {entries.map((entry) => (
            <li key={entry.id} className="flex gap-3 py-2.5" data-status={entry.status}>
              <StatusIcon status={entry.status} attention={entry.attention} />
              <div className="min-w-0 flex-1">
                <p className="text-sm text-ink">{entry.message}</p>
                <p className="text-xs text-ink-tertiary">
                  {time(entry.at)}
                  {entry.shared ? " · for everyone" : ""}
                </p>
              </div>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
