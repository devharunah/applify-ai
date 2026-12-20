"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";

/** A small spinner sized to sit inside a button's text. */
export function ButtonSpinner() {
  return (
    <span
      aria-hidden="true"
      className="inline-block h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent"
    />
  );
}

/**
 * Submit button for a plain form that posts and reloads the page. From the moment it is
 * pressed until the next page arrives it shows a spinner and `pendingLabel`, and cannot be
 * pressed again. Coming back with the browser's Back button resets it.
 */
export function SubmitButton({
  children,
  pendingLabel,
  className,
}: {
  children: ReactNode;
  pendingLabel: string;
  className: string;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    const form = button.current?.form;
    if (!form) return;
    const onSubmit = (event: SubmitEvent) => {
      // Only this button's press, and only if nothing (such as validation) stopped it.
      if (event.submitter === button.current && !event.defaultPrevented) setPending(true);
    };
    const onShow = (event: PageTransitionEvent) => {
      if (event.persisted) setPending(false);
    };
    form.addEventListener("submit", onSubmit);
    window.addEventListener("pageshow", onShow);
    return () => {
      form.removeEventListener("submit", onSubmit);
      window.removeEventListener("pageshow", onShow);
    };
  }, []);

  return (
    <button
      ref={button}
      type="submit"
      className={`${className} gap-2`}
      aria-disabled={pending}
      aria-busy={pending}
      onClick={(event) => {
        if (pending) event.preventDefault();
      }}
    >
      {pending ? <ButtonSpinner /> : null}
      {pending ? pendingLabel : children}
    </button>
  );
}
