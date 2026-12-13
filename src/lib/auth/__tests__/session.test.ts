/** @jest-environment node */
import { decideGate, sessionTokenFor } from "../session";

describe("access gate", () => {
  const base = { pathname: "/", cookie: undefined, password: undefined, requirePassword: false };

  it("is open on a laptop with no password set", async () => {
    expect(await decideGate(base)).toBe("allow");
  });

  it("fails closed when deployed without a password", async () => {
    expect(await decideGate({ ...base, requirePassword: true })).toBe("misconfigured");
  });

  it("sends visitors without the cookie to the login page", async () => {
    expect(await decideGate({ ...base, password: "s3cret" })).toBe("login");
    expect(await decideGate({ ...base, password: "s3cret", cookie: "wrong" })).toBe("login");
  });

  it("lets the right cookie through", async () => {
    const cookie = await sessionTokenFor("s3cret");
    expect(await decideGate({ ...base, password: "s3cret", cookie })).toBe("allow");
  });

  it("always allows the login page and the health check", async () => {
    const locked = { ...base, password: "s3cret", requirePassword: true };
    expect(await decideGate({ ...locked, pathname: "/login" })).toBe("allow");
    expect(await decideGate({ ...locked, pathname: "/api/health" })).toBe("allow");
  });

  it("never stores the password itself in the cookie", async () => {
    expect(await sessionTokenFor("s3cret")).not.toContain("s3cret");
  });
});
