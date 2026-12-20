import type { Route } from "next";
import Link from "next/link";

import { SignOutButton } from "@/components/auth-forms";

const items: { href: Route; label: string }[] = [
  { href: "/assistant", label: "Assistant" },
  { href: "/resume", label: "Resume" },
  { href: "/profile", label: "Profile" },
  { href: "/questions", label: "Questions" },
  { href: "/jobs", label: "Jobs" },
  { href: "/applications", label: "Applications" },
  { href: "/activity", label: "Activity" },
  { href: "/settings", label: "Settings" },
];

export function Nav({ admin = false, busy = false }: { admin?: boolean; busy?: boolean }) {
  return (
    <header className="border-b border-hairline">
      <nav
        className="mx-auto flex max-w-5xl flex-wrap items-center gap-1 px-4 py-3 sm:px-6"
        aria-label="Main"
      >
        <Link href="/" className="mr-auto w-full text-sm font-semibold text-ink sm:w-auto">
          Applify AI
        </Link>
        {[...items, ...(admin ? [{ href: "/members" as Route, label: "Members" }] : [])].map(
          (item) => (
            <Link
              key={item.href}
              href={item.href}
              className="rounded-md px-3 py-1.5 text-sm text-ink-subtle hover:bg-surface-2 hover:text-ink"
            >
              {item.label}
            </Link>
          ),
        )}
        {busy ? (
          <Link
            href="/activity"
            className="flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs text-primary"
            data-testid="running"
          >
            <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-hairline-strong border-t-primary" />
            Running…
          </Link>
        ) : null}
        <SignOutButton />
      </nav>
    </header>
  );
}
