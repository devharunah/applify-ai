"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, type ReactNode, useState } from "react";

import { buttonClass, inputClass } from "@/components/ui";
import { authClient } from "@/lib/auth/client";

/** Mirrors MIN_PASSWORD_LENGTH in `src/lib/auth/auth.ts`, which is what actually enforces it. */
const MIN_PASSWORD_LENGTH = 10;

function Field({
  label,
  name,
  type = "text",
  autoComplete,
  minLength,
}: {
  label: string;
  name: string;
  type?: string;
  autoComplete: string;
  minLength?: number;
}) {
  return (
    <label className="grid gap-1.5 text-sm text-ink-muted">
      {label}
      <input
        type={type}
        name={name}
        required
        autoComplete={autoComplete}
        {...(minLength ? { minLength } : {})}
        className={inputClass}
      />
    </label>
  );
}

function useSubmit(action: (form: FormData) => Promise<string | null>) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      setError(await action(new FormData(event.currentTarget)));
    } catch {
      setError("Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return { error, busy, onSubmit };
}

const text = (form: FormData, key: string) => String(form.get(key) ?? "");

function Shell({
  error,
  busy,
  onSubmit,
  button,
  children,
}: {
  error: string | null;
  busy: boolean;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  button: string;
  children: ReactNode;
}) {
  return (
    <form onSubmit={onSubmit} className="mt-6 grid gap-3">
      {children}
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      <button type="submit" disabled={busy} className={buttonClass}>
        {button}
      </button>
    </form>
  );
}

export function SignInForm() {
  const router = useRouter();
  const form = useSubmit(async (data) => {
    const { error } = await authClient.signIn.email({
      email: text(data, "email"),
      password: text(data, "password"),
    });
    if (error)
      return error.status === 429
        ? "Too many tries. Wait a minute."
        : "That email and password do not match.";
    router.replace("/assistant");
    router.refresh();
    return null;
  });

  return (
    <Shell {...form} button="Sign in">
      <Field label="Email" name="email" type="email" autoComplete="email" />
      <Field label="Password" name="password" type="password" autoComplete="current-password" />
      <p className="text-sm text-ink-subtle">
        <Link href="/forgot-password" className="text-primary-hover hover:underline">
          Forgot your password?
        </Link>
      </p>
    </Shell>
  );
}

export function SignUpForm() {
  const router = useRouter();
  const form = useSubmit(async (data) => {
    const { error } = await authClient.signUp.email({
      name: text(data, "name"),
      email: text(data, "email"),
      password: text(data, "password"),
    });
    if (error) return error.message || "Could not create the account.";
    router.replace("/resume");
    router.refresh();
    return null;
  });

  return (
    <Shell {...form} button="Create account">
      <Field label="Name" name="name" autoComplete="name" />
      <Field label="Email" name="email" type="email" autoComplete="email" />
      <Field
        label={`Password (at least ${MIN_PASSWORD_LENGTH} characters)`}
        name="password"
        type="password"
        autoComplete="new-password"
        minLength={MIN_PASSWORD_LENGTH}
      />
    </Shell>
  );
}

export function ForgotPasswordForm() {
  const [sent, setSent] = useState(false);
  const form = useSubmit(async (data) => {
    const { error } = await authClient.requestPasswordReset({
      email: text(data, "email"),
      redirectTo: "/reset-password",
    });
    if (error)
      return error.status === 429
        ? "Too many tries. Wait a minute."
        : "Could not send the email. Try again.";
    setSent(true);
    return null;
  });

  if (sent) {
    return (
      <output className="block mt-6 text-sm text-ink-muted">
        If that email has an account, a reset link is on its way. It works for one hour.
      </output>
    );
  }

  return (
    <Shell {...form} button="Send reset link">
      <Field label="Email" name="email" type="email" autoComplete="email" />
    </Shell>
  );
}

export function ResetPasswordForm({ token }: { token: string }) {
  const router = useRouter();
  const form = useSubmit(async (data) => {
    const { error } = await authClient.resetPassword({
      newPassword: text(data, "password"),
      token,
    });
    if (error) return "That link has expired or was already used. Ask for a new one.";
    router.replace("/login?reset=1");
    return null;
  });

  return (
    <Shell {...form} button="Save new password">
      <Field
        label={`New password (at least ${MIN_PASSWORD_LENGTH} characters)`}
        name="password"
        type="password"
        autoComplete="new-password"
        minLength={MIN_PASSWORD_LENGTH}
      />
    </Shell>
  );
}

export function SignOutButton() {
  const router = useRouter();
  return (
    <button
      type="button"
      onClick={async () => {
        await authClient.signOut();
        router.replace("/login");
        router.refresh();
      }}
      className="rounded-md px-3 py-1.5 text-sm text-ink-subtle hover:bg-surface-2 hover:text-ink"
    >
      Sign out
    </button>
  );
}
