/** @jest-environment node */
import { decideGate } from "../session";

describe("access gate", () => {
  const base = { pathname: "/jobs", hasSessionCookie: false, authConfigured: true };

  it("sends visitors without a session cookie to sign in", () => {
    expect(decideGate(base)).toBe("login");
  });

  it("lets a session cookie through to the real check in the page or route", () => {
    expect(decideGate({ ...base, hasSessionCookie: true })).toBe("allow");
  });

  it("always allows the sign-in pages, Better Auth's endpoints and the health check", () => {
    for (const pathname of [
      "/login",
      "/signup",
      "/forgot-password",
      "/reset-password",
      "/api/auth/sign-in/email",
      "/api/health",
    ]) {
      expect(decideGate({ ...base, pathname })).toBe("allow");
    }
  });

  it("leaves the worker API to its own bearer token", () => {
    expect(decideGate({ ...base, pathname: "/api/worker/next" })).toBe("allow");
  });

  it("does not treat look-alike paths as open", () => {
    expect(decideGate({ ...base, pathname: "/login/extra" })).toBe("login");
    expect(decideGate({ ...base, pathname: "/api/authx" })).toBe("login");
  });

  it("fails closed when deployed without a secret, except for the health check", () => {
    const broken = { ...base, authConfigured: false, hasSessionCookie: true };
    expect(decideGate(broken)).toBe("misconfigured");
    expect(decideGate({ ...broken, pathname: "/login" })).toBe("misconfigured");
    expect(decideGate({ ...broken, pathname: "/api/health" })).toBe("allow");
  });
});
