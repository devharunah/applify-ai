export type GateDecision = "allow" | "login" | "misconfigured";

interface GateInput {
  pathname: string;
  /** Whether the request carries a Better Auth session cookie. Not yet checked against the database. */
  hasSessionCookie: boolean;
  /** Whether this server can sign sessions: always off production, BETTER_AUTH_SECRET in production. */
  authConfigured: boolean;
}

/** Pages and endpoints a signed-out visitor may reach. */
export const OPEN_PAGES = ["/login", "/signup", "/forgot-password", "/reset-password"];
const OPEN_API = ["/api/health"];

/**
 * The cheap first check in `src/proxy.ts`: no session cookie, no entry. The cookie is only
 * proven by `requireUser()` and `userFromRequest()` in `current-user.ts`, which every page
 * and route that touches data calls. `/api/worker/*` checks its own bearer token.
 */
export function decideGate(input: GateInput): GateDecision {
  const { pathname, hasSessionCookie, authConfigured } = input;

  if (OPEN_API.includes(pathname)) return "allow";
  if (!authConfigured) return "misconfigured";
  if (
    OPEN_PAGES.includes(pathname) ||
    pathname.startsWith("/api/auth/") ||
    pathname.startsWith("/api/worker/")
  )
    return "allow";

  return hasSessionCookie ? "allow" : "login";
}
