import type { Db } from "./types";

/** Stands in for `local.ts` in the Cloudflare build, which must not bundle the embedded Postgres. */
export async function createLocalDb(): Promise<Db> {
  throw new Error("Missing environment variable DATABASE_URL. See .env.example.");
}
