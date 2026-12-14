"use client";

import { createAuthClient } from "better-auth/react";

/** The browser side of Better Auth. It talks to `/api/auth/*` on the same origin. */
export const authClient = createAuthClient();
