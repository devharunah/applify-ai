import Link from "next/link";

import { SignInForm } from "@/components/auth-forms";
import { AuthPage } from "@/components/auth-page";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ reset?: string }>;
}) {
  const { reset } = await searchParams;

  return (
    <AuthPage
      title="Sign in"
      lead={reset ? "Your password is changed. Sign in with the new one." : "Welcome back."}
      footer={
        <>
          No account yet?{" "}
          <Link href="/signup" className="text-primary-hover hover:underline">
            Create one
          </Link>
        </>
      }
    >
      <SignInForm />
    </AuthPage>
  );
}
