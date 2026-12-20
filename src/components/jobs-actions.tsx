"use client";

import { useEffect, useState } from "react";

import { ButtonSpinner } from "@/components/submit-button";
import { buttonClass, secondaryButtonClass } from "@/components/ui";

const ACTIONS = [
  {
    key: "refresh",
    action: "/api/jobs/refresh",
    label: "Refresh jobs",
    pending: "Refreshing…",
    status: "Reading every company's job board. This can take a minute.",
    primary: false,
  },
  {
    key: "score",
    action: "/api/jobs/score",
    label: "Score jobs",
    pending: "Scoring…",
    status: "Scoring how well each job fits your resume.",
    primary: false,
  },
  {
    key: "queue",
    action: "/api/applications/queue",
    label: "Queue matches",
    pending: "Queueing…",
    status: "Queueing the jobs that score high enough to apply to.",
    primary: true,
  },
] as const;

type ActionKey = (typeof ACTIONS)[number]["key"];

/**
 * Refresh, Score and Queue on the Jobs page. Each is a plain form post that reloads the page
 * when done; while one runs it shows a spinner and what it is doing, and the others wait.
 */
export function JobsActions() {
  const [running, setRunning] = useState<ActionKey | null>(null);

  useEffect(() => {
    const onShow = (event: PageTransitionEvent) => {
      if (event.persisted) setRunning(null);
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);

  const current = ACTIONS.find((item) => item.key === running);

  return (
    <div className="flex flex-col items-end gap-2">
      <div className="flex flex-wrap gap-2">
        {ACTIONS.map((item) => (
          <form
            key={item.key}
            action={item.action}
            method="post"
            onSubmit={(event) => {
              if (running) {
                event.preventDefault();
                return;
              }
              setRunning(item.key);
            }}
          >
            <button
              type="submit"
              className={`${item.primary ? buttonClass : secondaryButtonClass} gap-2 ${
                running && running !== item.key ? "opacity-50" : ""
              }`}
              aria-disabled={running !== null}
              aria-busy={running === item.key}
            >
              {running === item.key ? <ButtonSpinner /> : null}
              {running === item.key ? item.pending : item.label}
            </button>
          </form>
        ))}
      </div>
      <output className="min-h-4 text-xs text-ink-tertiary" data-testid="jobs-working">
        {current?.status ?? ""}
      </output>
    </div>
  );
}
