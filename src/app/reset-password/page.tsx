import Link from "next/link";

import { ResetPasswordForm } from "@/components/auth-forms";
import { AuthPage } from "@/components/auth-page";

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; error?: string }>;
}) {
  const { token, error } = await searchParams;
  const usable = token && !error;

  return (
    <AuthPage
      title="Choose a new password"
      lead={usable ? "Pick something you have not used here before." : "This link cannot be used."}
      footer={
        <Link href="/forgot-password" className="text-primary-hover hover:underline">
          Ask for a new link
        </Link>
      }
    >
      {usable ? (
        <ResetPasswordForm token={token} />
      ) : (
        <p role="alert" className="mt-6 text-sm text-danger">
          The reset link has expired or was already used.
        </p>
      )}
    </AuthPage>
  );
}
