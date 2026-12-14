/** @jest-environment node */
import { hashPassword, verifyPassword } from "../password";

describe("password hashing", () => {
  it("accepts the right password and refuses a wrong one", async () => {
    const hash = await hashPassword("correct horse battery");

    expect(hash.startsWith("pbkdf2-sha256$100000$")).toBe(true);
    expect(hash).not.toContain("correct horse battery");
    expect(await verifyPassword({ hash, password: "correct horse battery" })).toBe(true);
    expect(await verifyPassword({ hash, password: "correct horse batterY" })).toBe(false);
  });

  it("salts every hash", async () => {
    expect(await hashPassword("same password")).not.toBe(await hashPassword("same password"));
  });

  it("refuses hashes it did not make", async () => {
    for (const hash of [
      "",
      "plain",
      "scrypt$1$a$b",
      "pbkdf2-sha256$0$AAAA$AAAA",
      "pbkdf2-sha256$x$$",
    ]) {
      expect(await verifyPassword({ hash, password: "anything" })).toBe(false);
    }
  });
});
