import { createLocalDb } from "@/lib/db/local";
import { maySubmitFor, sendsForReal, setSendForReal } from "@/lib/settings";

const ALEX = "user-alex";
const BEA = "user-bea";

function withServerSwitch<T>(on: boolean, run: () => Promise<T>): Promise<T> {
  if (on) process.env["ALLOW_REAL_SUBMIT"] = "true";
  return run().finally(() => Reflect.deleteProperty(process.env, "ALLOW_REAL_SUBMIT"));
}

describe("sending applications for real", () => {
  it("is off for a new person", async () => {
    const db = await createLocalDb();
    expect(await sendsForReal(db, ALEX)).toBe(false);
    expect(await withServerSwitch(true, () => maySubmitFor(db, ALEX))).toBe(false);
  });

  it("needs both the server's switch and the person's own", async () => {
    const db = await createLocalDb();
    await setSendForReal(db, true, ALEX);

    expect(await withServerSwitch(false, () => maySubmitFor(db, ALEX))).toBe(false);
    expect(await withServerSwitch(true, () => maySubmitFor(db, ALEX))).toBe(true);
  });

  it("turns off again, and one person's switch never turns on another's", async () => {
    const db = await createLocalDb();
    await setSendForReal(db, true, ALEX);
    await setSendForReal(db, true, ALEX);

    expect(await withServerSwitch(true, () => maySubmitFor(db, BEA))).toBe(false);

    await setSendForReal(db, false, ALEX);
    expect(await sendsForReal(db, ALEX)).toBe(false);
  });
});
