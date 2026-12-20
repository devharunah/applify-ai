import { asc, eq } from "drizzle-orm";

import type { Db } from "@/lib/db";
import { invites, user } from "@/lib/db/schema";

export const normaliseEmail = (email: string) => email.trim().toLowerCase();

/** A plain shape check. The real proof is the person signing up with it. */
export const looksLikeEmail = (email: string) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normaliseEmail(email)) && email.length <= 254;

export async function isInvited(db: Db, email: string): Promise<boolean> {
  const rows = await db
    .select({ id: invites.id })
    .from(invites)
    .where(eq(invites.email, normaliseEmail(email)));
  return rows.length > 0;
}

export async function isAdmin(db: Db, userId: string): Promise<boolean> {
  const [row] = await db.select({ role: user.role }).from(user).where(eq(user.id, userId));
  return row?.role === "admin";
}

export type InviteResult = "invited" | "already_invited" | "already_member" | "bad_email";

export async function addInvite(db: Db, email: string, invitedBy: string): Promise<InviteResult> {
  if (!looksLikeEmail(email)) return "bad_email";
  const address = normaliseEmail(email);
  const member = await db.select({ id: user.id }).from(user).where(eq(user.email, address));
  if (member.length > 0) return "already_member";

  const added = await db
    .insert(invites)
    .values({ id: crypto.randomUUID(), email: address, invitedBy })
    .onConflictDoNothing()
    .returning({ id: invites.id });
  return added.length > 0 ? "invited" : "already_invited";
}

/** Withdraws an invite that has not been used. Never touches an account. */
export async function removeInvite(db: Db, id: string): Promise<void> {
  await db.delete(invites).where(eq(invites.id, id));
}

/** Called once an account exists: the first one becomes the admin, and the invite is used up. */
export async function afterSignUp(db: Db, created: { id: string; email: string }): Promise<void> {
  const admins = await db.select({ id: user.id }).from(user).where(eq(user.role, "admin"));
  if (admins.length === 0)
    await db.update(user).set({ role: "admin" }).where(eq(user.id, created.id));
  await db.delete(invites).where(eq(invites.email, normaliseEmail(created.email)));
}

export async function listMembers(db: Db) {
  return db
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      since: user.createdAt,
    })
    .from(user)
    .orderBy(asc(user.createdAt));
}

export async function listInvites(db: Db) {
  return db
    .select({ id: invites.id, email: invites.email, since: invites.createdAt })
    .from(invites)
    .orderBy(asc(invites.createdAt));
}
