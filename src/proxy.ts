import { type NextRequest, NextResponse } from "next/server";

import { SESSION_COOKIE, decideGate } from "@/lib/auth/session";

export async function proxy(request: NextRequest) {
  const decision = await decideGate({
    pathname: request.nextUrl.pathname,
    cookie: request.cookies.get(SESSION_COOKIE)?.value,
    password: process.env["APP_PASSWORD"],
    requirePassword: process.env["REQUIRE_PASSWORD"] === "true",
  });

  if (decision === "allow") return NextResponse.next();

  if (decision === "misconfigured") {
    return new NextResponse("This app is not set up yet: APP_PASSWORD is missing.", {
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
