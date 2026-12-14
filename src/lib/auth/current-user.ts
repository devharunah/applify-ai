import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { getAuth } from "./auth";

export interface CurrentUser {
  id: string;
  email: string;
  name: string;
}

async function sessionUser(requestHeaders: Headers): Promise<CurrentUser | null> {
  const auth = await getAuth();
  const found = await auth.api.getSession({ headers: requestHeaders });
  if (!found) return null;
  return { id: found.user.id, email: found.user.email, name: found.user.name };
}

/**
 * The signed-in person, for pages and Server Actions. Without a valid session it redirects
 * to the sign-in page. `src/proxy.ts` only looks for the cookie; this checks it.
 */
export async function requireUser(): Promise<CurrentUser> {
  const found = await sessionUser(await headers());
  if (!found) redirect("/login");
  return found;
}

/** The signed-in person for an API route, or `null`: the route then answers 401. */
export function userFromRequest(request: Request): Promise<CurrentUser | null> {
  return sessionUser(request.headers);
}

export const signInFirst = () => Response.json({ error: "Sign in first." }, { status: 401 });
