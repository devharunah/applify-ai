import Link from "next/link";

import { ForgotPasswordForm } from "@/components/auth-forms";
import { AuthPage } from "@/components/auth-page";
import { emailConfigured } from "@/lib/email/send";

export const dynamic = "force-dynamic";

export default function ForgotPasswordPage() {
  const canEmail = emailConfigured();
  const onLaptop = process.env["NODE_ENV"] !== "production";

  return (
    <AuthPage
      title="Reset your password"
      lead="We email you a link to choose a new one."
      footer={
        <Link href="/login" className="text-primary-hover hover:underline">
          Back to sign in
        </Link>
      }
    >
      {canEmail || onLaptop ? (
        <>
          {canEmail ? null : (
            <p className="mt-4 text-sm text-ink-subtle">
              Email is not set up here, so the link is printed in the server console instead.
            </p>
          )}
          <ForgotPasswordForm />
        </>
      ) : (
        <output className="block mt-6 text-sm text-ink-muted">
          Email is not set up on this server yet, so password reset is unavailable. Ask whoever runs
          this app to add a Resend key.
        </output>
      )}
    </AuthPage>
  );
}
