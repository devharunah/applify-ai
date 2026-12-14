/** @jest-environment node */
import { eq } from "drizzle-orm";

import { deleteAccount } from "@/lib/account";
import { createLocalDb } from "@/lib/db/local";
import { DEFAULT_USER_ID, answers, profile, session, user } from "@/lib/db/schema";
import type { FileStore } from "@/lib/storage/types";

import { claimUnownedData } from "../claim";

const now = new Date("2026-12-14T10:00:00Z");

const addUser = (db: Awaited<ReturnType<typeof createLocalDb>>, id: string) =>
  db.insert(user).values({ id, name: id, email: `${id}@example.com` });

describe("data saved before sign-in existed", () => {
  it("goes to the first account, and only the first", async () => {
    const db = await createLocalDb();
    await db.insert(profile).values({ userId: DEFAULT_USER_ID, data: {} });
    await db
      .insert(answers)
      .values({ userId: DEFAULT_USER_ID, key: "notice_period", question: "Notice?", answer: "1m" });

    await addUser(db, "first");
    expect(await claimUnownedData(db, "first")).toBe(true);
    expect((await db.select().from(profile))[0]?.userId).toBe("first");
    expect((await db.select().from(answers))[0]?.userId).toBe("first");

    await db.insert(profile).values({ userId: DEFAULT_USER_ID, data: {} });
    await addUser(db, "second");
    expect(await claimUnownedData(db, "second")).toBe(false);
    expect(await db.$count(profile, eq(profile.userId, "second"))).toBe(0);
  });
});

describe("deleteAccount", () => {
  it("removes the person's sign-in and sessions along with their data", async () => {
    const db = await createLocalDb();
    await addUser(db, "leaving");
    await addUser(db, "staying");
    await db.insert(session).values({
      id: "s1",
      token: "t1",
      userId: "leaving",
      expiresAt: new Date(now.getTime() + 60_000),
    });
    await db.insert(profile).values({ userId: "leaving", data: {} });
    await db.insert(profile).values({ userId: "staying", data: {} });
    const store: FileStore = { put: async () => {}, get: async () => null, delete: async () => {} };

    await deleteAccount(db, store, "leaving");

    expect((await db.select().from(user)).map((row) => row.id)).toEqual(["staying"]);
    expect(await db.$count(session)).toBe(0);
    expect((await db.select().from(profile)).map((row) => row.userId)).toEqual(["staying"]);
  });
});
