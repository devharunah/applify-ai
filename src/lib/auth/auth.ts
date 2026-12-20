import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";

import { type Db, getDb } from "@/lib/db";
import { account, rateLimit, session, user, verification } from "@/lib/db/schema";
import { sendEmail } from "@/lib/email/send";
import { requireEnv } from "@/lib/env";

import { claimUnownedData } from "./claim";
import { afterSignUp, isInvited } from "./members";
import { hashPassword, verifyPassword } from "./password";
import { mayRegister, signupPolicyFromEnv } from "./signup-policy";

/** Only ever used off production (laptop, `next dev`). Production must set BETTER_AUTH_SECRET. */
const DEV_ONLY_SECRET = "applify-ai-development-only-secret-never-use-in-production";

const isProduction = () => process.env["NODE_ENV"] === "production";

function authSecret(): string {
  return isProduction()
    ? requireEnv("BETTER_AUTH_SECRET")
    : process.env["BETTER_AUTH_SECRET"] || DEV_ONLY_SECRET;
}

export const MIN_PASSWORD_LENGTH = 10;

function buildAuth(db: Db) {
  const baseURL = process.env["BETTER_AUTH_URL"];

  return betterAuth({
    appName: "Applify AI",
    secret: authSecret(),
    ...(baseURL ? { baseURL } : {}),
    // Neon's HTTP driver has no interactive transactions.
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: { user, session, account, verification, rateLimit },
      transaction: false,
    }),
    emailAndPassword: {
      enabled: true,
      // Resend's shared sender cannot reach other people yet, so sign-in never waits on email.
      requireEmailVerification: false,
      minPasswordLength: MIN_PASSWORD_LENGTH,
      revokeSessionsOnPasswordReset: true,
      password: { hash: hashPassword, verify: verifyPassword },
      sendResetPassword: async ({ user: who, url }) => {
        try {
          await sendEmail({
            to: who.email,
            subject: "Reset your Applify AI password",
            text: `Someone asked to reset the password for this Applify AI account.\n\nTo choose a new password, open this link within an hour:\n${url}\n\nIf it was not you, ignore this email: your password stays as it is.`,
          });
        } catch (error) {
          // The page answers the same either way, so nobody learns which emails have accounts.
          console.error(
            "Password reset email failed",
            error instanceof Error ? error.message : error,
          );
        }
      },
    },
    rateLimit: {
      enabled: isProduction() && process.env["DISABLE_AUTH_RATE_LIMIT"] !== "true",
      storage: "database",
    },
    advanced: {
      // Cloudflare sets cf-connecting-ip itself; a visitor cannot forge it.
      ipAddress: { ipAddressHeaders: ["cf-connecting-ip", "x-forwarded-for"] },
    },
    databaseHooks: {
      user: {
        create: {
          before: async (candidate) => {
            const invited = await isInvited(db, candidate.email);
            if (!mayRegister(candidate.email, signupPolicyFromEnv(), invited)) {
              throw new APIError("FORBIDDEN", {
                message:
                  "This email has not been invited. Ask the person who runs this app to invite you.",
              });
            }
          },
          // The first account takes over anything saved before sign-in existed.
          after: async (created) => {
            await afterSignUp(db, created);
            await claimUnownedData(db, created.id);
          },
        },
      },
    },
    plugins: [nextCookies()],
  });
}

export type Auth = ReturnType<typeof buildAuth>;

const globalForAuth = globalThis as unknown as { __auth?: Promise<Auth> };

/** The one Better Auth instance, built on the same database as everything else. */
export function getAuth(): Promise<Auth> {
  globalForAuth.__auth ??= getDb().then(buildAuth);
  return globalForAuth.__auth;
}
