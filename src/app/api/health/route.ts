import { sql } from "drizzle-orm";

import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const db = await getDb();
  await db.execute(sql`select 1`);

  return Response.json({ ok: true, database: process.env["DATABASE_URL"] ? "neon" : "local" });
}
