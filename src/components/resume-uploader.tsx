"use client";

import { useRouter } from "next/navigation";
import { type DragEvent, useEffect, useRef, useState } from "react";

const ACCEPT =
  ".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document";

/** What the reader is doing, in the order it does it. Shown one after another while it waits. */
const STEPS = [
  "Uploading your file",
  "Reading through your resume",
  "Picking out your skills and experience",
  "Working out your level",
  "Almost done",
];

const STEP_MS = 3500;

function UploadIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-7 w-7"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 16V4" />
      <path d="m7 9 5-5 5 5" />
      <path d="M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
    </svg>
  );
}

function Spinner() {
  return (
    <span
      aria-hidden="true"
      className="inline-block h-8 w-8 animate-spin rounded-full border-2 border-hairline-strong border-t-primary"
    />
  );
}

/**
 * One click (or a drop) picks the file and sends it at once. While the server reads it, a
 * spinner and a running description of the work stay on screen, then the profile opens.
 */
export function ResumeUploader({ hasResume }: { hasResume: boolean }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [step, setStep] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = fileName !== null;

  useEffect(() => {
    if (!busy) return;
    const timer = setInterval(
      () => setStep((current) => Math.min(current + 1, STEPS.length - 1)),
      STEP_MS,
    );
    return () => clearInterval(timer);
  }, [busy]);

  async function upload(file: File) {
    setError(null);
    setStep(0);
    setFileName(file.name);
    const body = new FormData();
    body.set("resume", file);

    try {
      // The server answers with a redirect: to the profile when it worked, back here with an error when not.
      const response = await fetch("/api/resume", { method: "POST", body });
      const landed = new URL(response.url);
      const problem = landed.pathname === "/resume" ? landed.searchParams.get("error") : null;
      if (!response.ok || problem) {
        setError(problem ?? "The upload did not go through. Try again.");
        setFileName(null);
        return;
      }
      router.push(`${landed.pathname}${landed.search}` as never);
    } catch {
      setError("The upload did not go through. Check your connection and try again.");
      setFileName(null);
    }
  }

  function onDrop(event: DragEvent<HTMLButtonElement>) {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files[0];
    if (file && !busy) void upload(file);
  }

  if (busy) {
    return (
      <output
        aria-live="polite"
        className="flex items-center gap-5 rounded-xl border border-primary/40 bg-surface-1 p-6"
      >
        <Spinner />
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium text-ink">{fileName}</span>
          <span key={step} className="mt-1 block animate-pulse text-sm text-ink-subtle">
            {STEPS[step]}…
          </span>
          <span className="mt-3 flex gap-1.5" aria-hidden="true">
            {STEPS.map((label, index) => (
              <span
                key={label}
                className={`h-1 w-8 rounded-full transition-colors duration-500 ${index <= step ? "bg-primary" : "bg-surface-3"}`}
              />
            ))}
          </span>
        </span>
      </output>
    );
  }

  return (
    <div>
      {error ? (
        <p
          role="alert"
          className="mb-3 rounded-lg border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-danger"
        >
          {error}
        </p>
      ) : null}
      <button
        type="button"
        onClick={() => input.current?.click()}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={`flex w-full flex-col items-center gap-3 rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors ${dragging ? "border-primary bg-primary/10" : "border-hairline-strong bg-surface-1 hover:border-primary hover:bg-surface-2"}`}
      >
        <span className="flex h-14 w-14 items-center justify-center rounded-full bg-primary/15 text-primary-hover">
          <UploadIcon />
        </span>
        <span className="text-sm font-medium text-ink">
          {hasResume ? "Upload a new resume" : "Upload your resume"}
        </span>
        <span className="text-xs text-ink-tertiary">
          Click to choose a file, or drop it here. PDF or .docx, up to 5 MB.
        </span>
      </button>
      <input
        ref={input}
        type="file"
        name="resume"
        aria-label="Resume file"
        accept={ACCEPT}
        className="sr-only"
        tabIndex={-1}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void upload(file);
        }}
      />
    </div>
  );
}
