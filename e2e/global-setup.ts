import { type FullConfig, request } from "@playwright/test";

/** A made-up person. The address is on example.com, which can never receive mail. */
export const TEST_USER = {
  name: "Jordan Avery",
  email: "jordan.avery@example.com",
  // A throwaway value for the throwaway test database; it guards nothing real.
  password: "e2e-only-password-1234",
};

export const AUTH_STATE = "local-data/e2e-auth.json";

/**
 * Signs the made-up test person in once, before any spec runs, and saves the session cookie.
 * Every spec then starts signed in, except those that clear `storageState` on purpose.
 */
export default async function globalSetup(config: FullConfig) {
  const baseURL = config.projects[0]?.use.baseURL ?? "http://localhost:3000";
  const context = await request.newContext({ baseURL, extraHTTPHeaders: { origin: baseURL } });

  const signUp = await context.post("/api/auth/sign-up/email", { data: TEST_USER });
  if (!signUp.ok()) {
    // A server reused from an earlier run may already know this person.
    const signIn = await context.post("/api/auth/sign-in/email", {
      data: { email: TEST_USER.email, password: TEST_USER.password },
    });
    if (!signIn.ok()) {
      throw new Error(`Could not sign the test user in: ${signIn.status()} ${await signIn.text()}`);
    }
  }

  await context.storageState({ path: AUTH_STATE });
  await context.dispose();
}
