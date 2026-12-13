import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";

import * as schema from "./schema";
import type { Db } from "./types";

export function createNeonDb(connectionString: string): Db {
  return drizzle(neon(connectionString), { schema }) as unknown as Db;
}
