export const SESSION_COOKIE = "app_session";

/** The cookie holds a hash of the password, never the password itself. */
export async function sessionTokenFor(password: string): Promise<string> {
  const bytes = new TextEncoder().encode(`auto-ai-job-application:${password}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);

  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export type GateDecision = "allow" | "login" | "misconfigured";

interface GateInput {
  pathname: string;
  cookie: string | undefined;
  password: string | undefined;
  requirePassword: boolean;
}

const OPEN_PATHS = ["/login", "/api/login", "/api/health"];

/**
 * Decides whether a request may pass. With no password configured the app is open, which is
 * right on a laptop; the deployed app sets REQUIRE_PASSWORD and so fails closed instead.
 * `/api/worker/*` is not covered here: it checks its own bearer token.
 */
export async function decideGate(input: GateInput): Promise<GateDecision> {
  const { pathname, cookie, password, requirePassword } = input;

  if (OPEN_PATHS.includes(pathname) || pathname.startsWith("/api/worker/")) return "allow";
  if (!password) return requirePassword ? "misconfigured" : "allow";

  return cookie === (await sessionTokenFor(password)) ? "allow" : "login";
}
