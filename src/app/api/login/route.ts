import { NextResponse } from "next/server";

import { SESSION_COOKIE, sessionTokenFor } from "@/lib/auth/session";

export async function POST(request: Request) {
  const form = await request.formData();
  const attempt = form.get("password");
  const password = process.env["APP_PASSWORD"];

  if (!password || typeof attempt !== "string" || attempt !== password) {
    return NextResponse.redirect(new URL("/login?error=1", request.url), 303);
  }

  const response = NextResponse.redirect(new URL("/", request.url), 303);
  response.cookies.set(SESSION_COOKIE, await sessionTokenFor(password), {
    httpOnly: true,
    secure: new URL(request.url).protocol === "https:",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });

  return response;
}
