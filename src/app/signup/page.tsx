import Link from "next/link";

import { SignUpForm } from "@/components/auth-forms";
import { AuthPage } from "@/components/auth-page";

export default function SignUpPage() {
  return (
    <AuthPage
      title="Create your account"
      lead="Your resume, answers and applications are seen by you alone."
      footer={
        <>
          Already have an account?{" "}
          <Link href="/login" className="text-primary-hover hover:underline">
            Sign in
          </Link>
        </>
      }
    >
      <SignUpForm />
    </AuthPage>
  );
}
