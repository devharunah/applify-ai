import { desc, eq } from "drizzle-orm";

import type { Db } from "@/lib/db";
import { assistantMessages } from "@/lib/db/schema";

import type { ChatTurn } from "./agent";

export interface StoredStep {
  label: string;
  status: "started" | "done" | "failed";
  detail?: string;
}

export interface StoredMessage extends ChatTurn {
  id: string;
  steps: StoredStep[];
}

/** The latest messages of this person's chat, oldest first. */
export async function listMessages(db: Db, userId: string, limit = 40): Promise<StoredMessage[]> {
  const rows = await db
    .select()
    .from(assistantMessages)
    .where(eq(assistantMessages.userId, userId))
    .orderBy(desc(assistantMessages.createdAt))
    .limit(limit);
  return rows.reverse().map((row) => ({
    id: row.id,
    role: row.role,
    content: row.content,
    steps: Array.isArray(row.steps) ? (row.steps as StoredStep[]) : [],
  }));
}

export async function saveMessage(
  db: Db,
  userId: string,
  message: ChatTurn & { steps?: StoredStep[] },
): Promise<void> {
  await db.insert(assistantMessages).values({ userId, ...message, steps: message.steps ?? null });
}

export async function clearMessages(db: Db, userId: string): Promise<void> {
  await db.delete(assistantMessages).where(eq(assistantMessages.userId, userId));
}
