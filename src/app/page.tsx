import Link from "next/link";

import { buttonClass } from "@/components/ui";

const steps = [
  { title: "Upload your resume", body: "PDF or Word. That is the only file you give it." },
  { title: "Answer once", body: "A short questionnaire covers what resumes leave out." },
  { title: "It applies for you", body: "Strong matches get a filled and submitted form." },
];

export default function Home() {
  return (
    <main className="mx-auto flex min-h-screen max-w-4xl flex-col justify-center px-6 py-20">
      <p className="text-sm font-medium text-primary-hover">Auto AI job application</p>
      <h1 className="mt-4 max-w-2xl text-5xl font-semibold tracking-tight text-ink">
        Upload your resume. Answer once. We apply for you.
      </h1>
      <p className="mt-5 max-w-xl text-lg leading-8 text-ink-subtle">
        The app reads your resume, finds jobs that fit, and sends the applications without stopping
        to ask you anything along the way.
      </p>
      <div className="mt-8">
        <Link href="/resume" className={buttonClass}>
          Upload your resume
        </Link>
      </div>
      <ol className="mt-12 grid gap-4 sm:grid-cols-3">
        {steps.map((step, index) => (
          <li key={step.title} className="rounded-xl border border-hairline bg-surface-1 p-5">
            <span className="font-mono text-xs text-ink-tertiary">0{index + 1}</span>
            <h2 className="mt-3 text-base font-medium text-ink">{step.title}</h2>
            <p className="mt-1 text-sm leading-6 text-ink-subtle">{step.body}</p>
          </li>
        ))}
      </ol>
    </main>
  );
}
