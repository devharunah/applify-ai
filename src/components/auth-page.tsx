import type { ReactNode } from "react";

/** The narrow centred frame shared by the sign-in, sign-up and password pages. */
export function AuthPage({
  title,
  lead,
  children,
  footer,
}: {
  title: string;
  lead: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center px-6">
      <p className="text-sm font-medium text-primary-hover">Applify AI</p>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight text-ink">{title}</h1>
      <p className="mt-2 text-sm text-ink-subtle">{lead}</p>
      {children}
      {footer ? <p className="mt-6 text-sm text-ink-subtle">{footer}</p> : null}
    </main>
  );
}
