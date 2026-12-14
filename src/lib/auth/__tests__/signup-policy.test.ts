import { mayRegister } from "../signup-policy";

describe("who may create an account", () => {
  it("lets anyone in when no list is required (laptop, tests, demo)", () => {
    expect(mayRegister("a@example.com", { allowed: undefined, requireAllowlist: false })).toBe(
      true,
    );
  });

  it("lets nobody in on the deployed app until a list is set", () => {
    expect(mayRegister("a@example.com", { allowed: undefined, requireAllowlist: true })).toBe(
      false,
    );
    expect(mayRegister("a@example.com", { allowed: " , ", requireAllowlist: true })).toBe(false);
  });

  it("only lets listed emails in, ignoring case and spaces", () => {
    const policy = { allowed: " A@Example.com , b@example.com", requireAllowlist: true };
    expect(mayRegister("a@example.com", policy)).toBe(true);
    expect(mayRegister(" B@EXAMPLE.COM ", policy)).toBe(true);
    expect(mayRegister("c@example.com", policy)).toBe(false);
  });

  it("applies a list even where one is not required", () => {
    expect(
      mayRegister("c@example.com", { allowed: "a@example.com", requireAllowlist: false }),
    ).toBe(false);
  });
});
