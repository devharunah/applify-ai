import { mkdirSync } from "node:fs";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";

import * as schema from "./schema";
import type { Db } from "./types";

/**
 * An embedded Postgres for local development, tests and CI, so none of them need a
 * connection string. Pass no directory for a throwaway in-memory database.
 */
export async function createLocalDb(dataDir?: string): Promise<Db> {
  if (dataDir) {
    mkdirSync(dataDir, { recursive: true });
  }

  const client = dataDir ? new PGlite(dataDir) : new PGlite();
  const db = drizzle(client, { schema });

  await migrate(db, { migrationsFolder: path.join(process.cwd(), "drizzle") });

  return db as unknown as Db;
}
