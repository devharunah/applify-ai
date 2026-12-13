import type { Db } from "./types";

export * as schema from "./schema";
export { DEFAULT_USER_ID } from "./schema";
export type { Db } from "./types";

const globalForDb = globalThis as unknown as { __db?: Promise<Db> };

async function connect(): Promise<Db> {
  const url = process.env["DATABASE_URL"];

  if (url) {
    const { createNeonDb } = await import("./neon");
    return createNeonDb(url);
  }

  if (process.env["NODE_ENV"] === "production" && process.env["ALLOW_LOCAL_DB"] !== "true") {
    throw new Error("Missing environment variable DATABASE_URL. See .env.example.");
  }

  const { createLocalDb } = await import("@/lib/db/local");
  return createLocalDb(process.env["LOCAL_DB_DIR"] ?? "local-data/pglite");
}

/**
 * The one database handle. Neon when `DATABASE_URL` is set; otherwise an embedded Postgres
 * under `local-data/`, which is how development, tests and CI run without credentials.
 */
export function getDb(): Promise<Db> {
  globalForDb.__db ??= connect();
  return globalForDb.__db;
}
