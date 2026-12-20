import { and, asc, eq, isNotNull, isNull, max } from "drizzle-orm";

import type { Db } from "@/lib/db";
import { answers, companies, discoveryChecks } from "@/lib/db/schema";

import { fetchCompanyJobs } from "../sources";
import type { FeedFetcher, Platform } from "../types";
import { REMOTE_BOARDS, type RemoteBoard, type SeenCompany } from "./boards";

/** The boards ask for few calls; six hours apart is a handful a day. */
const COLLECT_EVERY_MS = 6 * 60 * 60 * 1000;
/** Each check can take up to nine requests, so one call checks only a few names. */
export const CHECKS_PER_CALL = 6;
const MAX_QUERIES = 6;
const PLATFORMS: Platform[] = ["greenhouse", "lever", "ashby"];

/** Never touched, whatever a board lists: the product never automates them. */
const NEVER = /linkedin|indeed/i;

export const companyKey = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Likely board tokens for a company: the board's own short name, then forms of its name. */
export function tokensFor(company: SeenCompany): string[] {
  const lower = company.name.toLowerCase().trim();
  const plain = lower.replace(/\b(inc|llc|ltd|limited|gmbh|corp|corporation|co)\b\.?/g, "").trim();
  return [
    ...new Set(
      [
        company.hint?.toLowerCase(),
        plain.replace(/[^a-z0-9]/g, ""),
        plain.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""),
      ].filter((token): token is string => Boolean(token) && /^[a-z0-9-]{2,60}$/.test(token ?? "")),
    ),
  ];
}

/** The job titles everyone is looking for, as board searches. Shared: no person is named. */
export async function searchTerms(db: Db): Promise<string[]> {
  const rows = await db
    .select({ answer: answers.answer })
    .from(answers)
    .where(eq(answers.key, "target_roles"));
  const terms = new Map<string, string>();
  for (const row of rows) {
    for (const role of row.answer.split(/[\n,]/)) {
      const term = role.trim();
      if (term && !terms.has(term.toLowerCase())) terms.set(term.toLowerCase(), term);
    }
  }
  return [...terms.values()].slice(0, MAX_QUERIES);
}

export interface CollectResult {
  /** False when the last collection was too recent, so the boards were left alone. */
  ran: boolean;
  newNames: number;
}

/** Asks the remote boards for each search term and remembers every company name not seen before. */
export async function collectNames(
  db: Db,
  fetcher: FeedFetcher,
  terms: string[],
  now = new Date(),
  boards: RemoteBoard[] = REMOTE_BOARDS,
): Promise<CollectResult> {
  const [last] = await db.select({ at: max(discoveryChecks.seenAt) }).from(discoveryChecks);
  if (terms.length === 0 || (last?.at && now.getTime() - last.at.getTime() < COLLECT_EVERY_MS)) {
    return { ran: false, newNames: 0 };
  }

  const seen = new Map<string, SeenCompany>();
  for (const board of boards) {
    for (const term of terms) {
      try {
        for (const company of board.read(await fetcher(board.searchUrl(term)))) {
          const key = companyKey(company.name);
          if (key.length >= 2 && !NEVER.test(company.name) && !seen.has(key))
            seen.set(key, company);
        }
      } catch (error) {
        console.error(
          `${board.name} search failed`,
          error instanceof Error ? error.message : error,
        );
      }
    }
  }
  if (seen.size === 0) return { ran: true, newNames: 0 };

  const added = await db
    .insert(discoveryChecks)
    .values(
      [...seen].map(([key, company]) => ({
        key,
        name: company.name,
        hint: company.hint,
        seenAt: now,
      })),
    )
    .onConflictDoNothing()
    .returning({ key: discoveryChecks.key });
  return { ran: true, newNames: added.length };
}

export interface CheckResult {
  checked: number;
  found: { name: string; platform: Platform; boardToken: string }[];
  remaining: number;
}

/** Finds which board, if any, a company publishes its jobs on. Any failure counts as "none there". */
async function findBoard(
  company: SeenCompany,
  fetcher: FeedFetcher,
): Promise<{ platform: Platform; boardToken: string } | null> {
  for (const boardToken of tokensFor(company)) {
    for (const platform of PLATFORMS) {
      try {
        if ((await fetchCompanyJobs({ platform, boardToken }, fetcher)).length > 0) {
          return { platform, boardToken };
        }
      } catch {
        // No board under that name on that site.
      }
    }
  }
  return null;
}

/**
 * Checks a few unchecked names. A company with a board joins the companies the app reads,
 * marked "discovered"; from then on its jobs come from its own board like any other.
 */
export async function checkSome(
  db: Db,
  fetcher: FeedFetcher,
  limit = CHECKS_PER_CALL,
  now = new Date(),
): Promise<CheckResult> {
  const batch = await db
    .select()
    .from(discoveryChecks)
    .where(isNull(discoveryChecks.checkedAt))
    .orderBy(asc(discoveryChecks.seenAt), asc(discoveryChecks.key))
    .limit(limit);

  const found: CheckResult["found"] = [];
  for (const row of batch) {
    const board = await findBoard({ name: row.name, hint: row.hint }, fetcher);
    await db
      .update(discoveryChecks)
      .set({
        checkedAt: now,
        platform: board?.platform ?? null,
        boardToken: board?.boardToken ?? null,
      })
      .where(eq(discoveryChecks.key, row.key));
    if (board) {
      await db
        .insert(companies)
        .values({ ...board, name: row.name, source: "discovered" })
        .onConflictDoNothing();
      found.push({ name: row.name, ...board });
    }
  }

  const left = await db
    .select({ key: discoveryChecks.key })
    .from(discoveryChecks)
    .where(isNull(discoveryChecks.checkedAt));
  return { checked: batch.length, found, remaining: left.length };
}

/** How many companies discovery has found so far, for the Jobs page. */
export async function discoveredCount(db: Db): Promise<number> {
  const rows = await db
    .select({ key: discoveryChecks.key })
    .from(discoveryChecks)
    .where(and(isNotNull(discoveryChecks.checkedAt), isNotNull(discoveryChecks.platform)));
  return rows.length;
}
