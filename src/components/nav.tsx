import type { Route } from "next";
import Link from "next/link";

import { SignOutButton } from "@/components/auth-forms";

const items: { href: Route; label: string }[] = [
  { href: "/resume", label: "Resume" },
  { href: "/profile", label: "Profile" },
  { href: "/questions", label: "Questions" },
  { href: "/jobs", label: "Jobs" },
  { href: "/applications", label: "Applications" },
  { href: "/settings", label: "Settings" },
];

export function Nav({ admin = false }: { admin?: boolean }) {
  return (
    <header className="border-b border-hairline">
      <nav className="mx-auto flex max-w-5xl items-center gap-1 px-6 py-3" aria-label="Main">
        <Link href="/" className="mr-auto text-sm font-semibold text-ink">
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
        <SignOutButton />
      </nav>
    </header>
  );
}
