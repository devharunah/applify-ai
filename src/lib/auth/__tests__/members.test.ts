import { createLocalDb } from "@/lib/db/local";
import { user } from "@/lib/db/schema";

import { addInvite, afterSignUp, isAdmin, isInvited, listInvites, removeInvite } from "../members";
import { mayRegister } from "../signup-policy";

const LOCKED = { allowed: undefined, requireAllowlist: true };

async function makeUser(db: Awaited<ReturnType<typeof createLocalDb>>, id: string, email: string) {
  await db.insert(user).values({ id, name: id, email });
  await afterSignUp(db, { id, email });
}

describe("members and invites", () => {
  it("makes the first account the admin, and later ones members", async () => {
    const db = await createLocalDb();
    await makeUser(db, "first", "first@example.com");
    await makeUser(db, "second", "second@example.com");

    expect(await isAdmin(db, "first")).toBe(true);
    expect(await isAdmin(db, "second")).toBe(false);
  });

  it("lets an invited email register on a locked server, and not once the invite is withdrawn", async () => {
    const db = await createLocalDb();
    await makeUser(db, "admin", "admin@example.com");

    expect(await addInvite(db, " Sam@Example.com ", "admin")).toBe("invited");
    expect(mayRegister("sam@example.com", LOCKED, await isInvited(db, "SAM@example.com"))).toBe(
      true,
    );
    expect(mayRegister("other@example.com", LOCKED, await isInvited(db, "other@example.com"))).toBe(
      false,
    );

    const [invite] = await listInvites(db);
    await removeInvite(db, invite?.id ?? "");
    expect(mayRegister("sam@example.com", LOCKED, await isInvited(db, "sam@example.com"))).toBe(
      false,
    );
  });

  it("uses up the invite when the account is made, and refuses repeats and bad emails", async () => {
    const db = await createLocalDb();
    await makeUser(db, "admin", "admin@example.com");

    expect(await addInvite(db, "sam@example.com", "admin")).toBe("invited");
    expect(await addInvite(db, "sam@example.com", "admin")).toBe("already_invited");
    expect(await addInvite(db, "not an email", "admin")).toBe("bad_email");
    expect(await addInvite(db, "admin@example.com", "admin")).toBe("already_member");

    await makeUser(db, "sam", "sam@example.com");
    expect(await listInvites(db)).toEqual([]);
  });
});
