import { toNextJsHandler } from "better-auth/next-js";

import { getAuth } from "@/lib/auth/auth";

export const dynamic = "force-dynamic";

/** Sign-up, sign-in, sign-out and password reset, all served by Better Auth. */
export const { GET, POST } = toNextJsHandler(async (request: Request) =>
  (await getAuth()).handler(request),
);
