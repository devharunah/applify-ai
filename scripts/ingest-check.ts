// A live check, run by hand: pulls every company on the starting list into a throwaway
// in-memory database and reports what came back. Reads public job feeds only.
// Run: pnpm exec tsx scripts/ingest-check.ts
import { sql } from "drizzle-orm";

import { createLocalDb } from "@/lib/db/local";
import { SEED_COMPANIES } from "@/lib/jobs/companies";
import { ingestAll } from "@/lib/jobs/ingest";
import { jobCountsByCompany, seedCompanies } from "@/lib/jobs/repo";
import { networkFetcher } from "@/lib/jobs/sources";

async function main() {
  const db = await createLocalDb();
  await seedCompanies(db, SEED_COMPANIES);

  const summary = await ingestAll(db, networkFetcher, 6);
  const counts = await jobCountsByCompany(db);
  type Rows = { rows: unknown[] };
  const duplicates = (await db.execute(
    sql`select platform, external_id from jobs group by platform, external_id having count(*) > 1`,
  )) as Rows;
  const byPlatform = (await db.execute(
    sql`select platform, count(*)::int as jobs, count(*) filter (where description <> '')::int as with_text, count(pay_max)::int as with_pay, count(*) filter (where remote)::int as remote from jobs group by platform order by platform`,
  )) as Rows;

  console.log(
    JSON.stringify(
      { summary, byPlatform: byPlatform.rows, duplicates: duplicates.rows.length },
      null,
      2,
    ),
  );
  console.log(
    counts
      .filter((row) => row.jobs === 0)
      .map((row) => `EMPTY: ${row.name}`)
      .join("\n") || "Every company returned jobs.",
  );
}

main().then(
  () => process.exit(0),
  (error) => {
    console.error(error);
    process.exit(1);
  },
);
