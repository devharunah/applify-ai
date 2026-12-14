import { getSessionCookie } from "better-auth/cookies";
import { type NextRequest, NextResponse } from "next/server";

import { decideGate } from "@/lib/auth/session";

export async function proxy(request: NextRequest) {
  const decision = decideGate({
    pathname: request.nextUrl.pathname,
    hasSessionCookie: Boolean(getSessionCookie(request)),
    authConfigured:
      process.env["NODE_ENV"] !== "production" || Boolean(process.env["BETTER_AUTH_SECRET"]),
  });

  if (decision === "allow") return NextResponse.next();

  if (decision === "misconfigured") {
    return new NextResponse("This app is not set up yet: BETTER_AUTH_SECRET is missing.", {
      status: 503,
    });
  }

  if (request.nextUrl.pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  }

  return NextResponse.redirect(new URL("/login", request.url));
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
