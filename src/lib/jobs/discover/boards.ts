/**
 * Remote job boards used only to learn company names. Their jobs are never shown or applied
 * to: a company counts only if it has its own Greenhouse, Lever or Ashby board, and the app
 * then reads that board directly. Both boards ask to be credited, which the Jobs page does,
 * and to be called sparingly, which `collectNames` does (at most every six hours).
 */

export interface SeenCompany {
  name: string;
  /** The board's own short name for the company, a good first guess at a board token. */
  hint: string | null;
}

export interface RemoteBoard {
  name: string;
  searchUrl: (query: string) => string;
  read: (json: unknown) => SeenCompany[];
}

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" ? (value as Record<string, unknown>) : {};

const text = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null);

function listOf(json: unknown, key: string): Record<string, unknown>[] {
  const items = record(json)[key];
  return Array.isArray(items) ? items.map(record) : [];
}

export const HIMALAYAS: RemoteBoard = {
  name: "Himalayas",
  searchUrl: (query) => `https://himalayas.app/jobs/api/search?q=${encodeURIComponent(query)}`,
  read: (json) =>
    listOf(json, "jobs").flatMap((job) => {
      const name = text(job["companyName"]);
      return name ? [{ name, hint: text(job["companySlug"]) }] : [];
    }),
};

export const REMOTIVE: RemoteBoard = {
  name: "Remotive",
  searchUrl: (query) => `https://remotive.com/api/remote-jobs?search=${encodeURIComponent(query)}`,
  read: (json) =>
    listOf(json, "jobs").flatMap((job) => {
      const name = text(job["company_name"]);
      return name ? [{ name, hint: null }] : [];
    }),
};

export const REMOTE_BOARDS = [HIMALAYAS, REMOTIVE];
