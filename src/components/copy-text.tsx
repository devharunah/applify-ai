"use client";

import { useState } from "react";

import { secondaryButtonClass } from "@/components/ui";

/** Shows a short text with a button that copies it. */
export function CopyText({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);

  return (
    <div className="flex flex-wrap items-center gap-3">
      <code className="rounded-lg border border-hairline bg-surface-2 px-3 py-2 font-mono text-sm text-ink">
        {text}
      </code>
      <button
        type="button"
        className={secondaryButtonClass}
        onClick={() => {
          void navigator.clipboard.writeText(text).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          });
        }}
      >
        {copied ? "Copied" : label}
      </button>
    </div>
  );
}
