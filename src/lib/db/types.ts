import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import type * as schema from "./schema";

/** Both drivers (Neon in production, PGlite locally) satisfy this. */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;
