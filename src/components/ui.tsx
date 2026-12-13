import type { ReactNode } from "react";

export function PageHeader({ title, lead }: { title: string; lead?: string }) {
  return (
    <div className="mb-8">
      <h1 className="text-3xl font-semibold tracking-tight text-ink">{title}</h1>
      {lead ? <p className="mt-2 max-w-2xl text-base leading-7 text-ink-subtle">{lead}</p> : null}
    </div>
  );
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-xl border border-hairline bg-surface-1 p-6 ${className}`}>
      {children}
    </section>
  );
}

type Tone = "success" | "warn" | "danger" | "neutral";

const TONES: Record<Tone, string> = {
  success: "border-success/40 bg-success/10 text-success",
  warn: "border-warn/40 bg-warn/10 text-warn",
  danger: "border-danger/40 bg-danger/10 text-danger",
  neutral: "border-hairline bg-surface-2 text-ink-muted",
};

export function Notice({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <output className={`mb-6 block rounded-lg border px-4 py-3 text-sm ${TONES[tone]}`}>
      {children}
    </output>
  );
}

export function Badge({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span
      className={`inline-block rounded-full border px-2.5 py-0.5 text-xs font-medium ${TONES[tone]}`}
    >
      {children}
    </span>
  );
}

export const buttonClass =
  "inline-flex items-center justify-center rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary-hover disabled:opacity-50";

export const secondaryButtonClass =
  "inline-flex items-center justify-center rounded-lg border border-hairline-strong px-4 py-2 text-sm font-medium text-ink-muted hover:bg-surface-2";

export const inputClass =
  "w-full rounded-lg border border-hairline bg-surface-2 px-3 py-2 text-sm text-ink outline-none placeholder:text-ink-tertiary focus:border-primary";
