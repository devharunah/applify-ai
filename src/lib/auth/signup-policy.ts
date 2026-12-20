export interface SignupPolicy {
  /** `SIGNUP_ALLOWED_EMAILS`: a comma-separated list. */
  allowed: string | undefined;
  /** `REQUIRE_SIGNUP_ALLOWLIST=true` on the deployed app: no list means nobody may join. */
  requireAllowlist: boolean;
}

const normalise = (email: string) => email.trim().toLowerCase();

/**
 * Decides whether an email may create an account. The deployed app is on a public address,
 * and every account can spend the OpenAI key, so there only listed people may join. On a
 * laptop, in tests and in the demo, anyone may.
 */
export function mayRegister(email: string, policy: SignupPolicy, invited = false): boolean {
  // An admin invited this person from the Members page.
  if (invited) return true;
  const list = (policy.allowed ?? "").split(",").map(normalise).filter(Boolean);
  if (list.length > 0) return list.includes(normalise(email));
  return !policy.requireAllowlist;
}

export function signupPolicyFromEnv(): SignupPolicy {
  return {
    allowed: process.env["SIGNUP_ALLOWED_EMAILS"],
    requireAllowlist: process.env["REQUIRE_SIGNUP_ALLOWLIST"] === "true",
  };
}
