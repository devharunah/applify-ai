/**
 * Hard filters: cheap yes/no rules from the questionnaire that run before any AI scoring.
 * They only drop a job when the rule is clearly broken. When the facts are unknown
 * (no location given, no pay published) the job passes and scoring decides.
 */

export type FilterResult = "pass" | "excluded_company" | "title" | "work_mode" | "location" | "pay";

export const FILTER_LABELS: Record<FilterResult, string> = {
  pass: "Passed the filters",
  excluded_company: "Company on your never-apply list",
  title: "Job title unlike the roles you want",
  work_mode: "Not your remote or on-site choice",
  location: "Somewhere you did not list",
  pay: "Top salary below your minimum",
};

export interface FilterJob {
  title: string;
  location: string | null;
  remote: boolean;
  payMax: number | null;
  payCurrency: string | null;
  companyName: string;
}

const norm = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9+#.]+/g, " ")
    .trim();

const list = (value: string | undefined, separator: RegExp) =>
  (value ?? "").split(separator).map(norm).filter(Boolean);

/** Words about level or contract, which say nothing about what the job is. */
const LEVEL_WORDS = new Set([
  "senior",
  "sr",
  "junior",
  "jr",
  "staff",
  "lead",
  "principal",
  "head",
  "chief",
  "associate",
  "mid",
  "intern",
  "internship",
  "graduate",
  "entry",
  "level",
  "i",
  "ii",
  "iii",
  "iv",
  "of",
  "the",
  "and",
  "a",
  "an",
  "for",
  "to",
  "in",
  "remote",
  "contract",
  "part",
  "full",
  "time",
]);

const keywords = (title: string) =>
  norm(title)
    .split(" ")
    .filter((word) => word && !LEVEL_WORDS.has(word));

/** True when the job title shares a meaningful word with one of the wanted roles. */
export function titleMatches(jobTitle: string, targetRoles: string[]): boolean {
  if (targetRoles.length === 0) return true;

  const jobWords = new Set(keywords(jobTitle));
  return targetRoles.some((role) => keywords(role).some((word) => jobWords.has(word)));
}

/** Country names (and common short forms) the location filter can recognise in a job's location. */
export const COUNTRY_NAMES: Record<string, string[]> = {
  "united states": ["united states", "usa", "u.s.", "us"],
  "united kingdom": ["united kingdom", "uk", "u.k.", "england", "scotland", "wales"],
  canada: ["canada"],
  ireland: ["ireland"],
  germany: ["germany"],
  france: ["france"],
  spain: ["spain"],
  portugal: ["portugal"],
  netherlands: ["netherlands"],
  poland: ["poland"],
  italy: ["italy"],
  sweden: ["sweden"],
  switzerland: ["switzerland"],
  india: ["india"],
  singapore: ["singapore"],
  japan: ["japan"],
  australia: ["australia"],
  brazil: ["brazil"],
  mexico: ["mexico"],
  israel: ["israel"],
  "united arab emirates": ["united arab emirates", "uae"],
  kenya: ["kenya"],
  uganda: ["uganda"],
  tanzania: ["tanzania"],
  rwanda: ["rwanda"],
  nigeria: ["nigeria"],
  ghana: ["ghana"],
  "south africa": ["south africa"],
  egypt: ["egypt"],
  ethiopia: ["ethiopia"],
};

export function countriesIn(location: string): Set<string> {
  const text = ` ${norm(location)} `;
  const found = new Set<string>();
  for (const [country, names] of Object.entries(COUNTRY_NAMES)) {
    if (names.some((name) => text.includes(` ${norm(name)} `))) found.add(country);
  }
  return found;
}

function canonicalCountries(places: string[]): Set<string> {
  const found = new Set<string>();
  for (const place of places) for (const country of countriesIn(place)) found.add(country);
  return found;
}

export function filterJob(job: FilterJob, answers: Record<string, string>): FilterResult {
  const excluded = list(answers["excluded_companies"], /[\n,]/);
  const company = norm(job.companyName);
  if (
    excluded.some((name) => company === name || company.includes(name) || name.includes(company))
  ) {
    return "excluded_company";
  }

  if (!titleMatches(job.title, list(answers["target_roles"], /[\n,]/))) return "title";

  const mode = answers["work_mode"] ?? "Any";
  if (mode === "Remote only" && !job.remote) return "work_mode";
  if (mode === "On-site" && job.remote) return "work_mode";

  const workCountries = list(answers["work_countries"], /[\n,]/);
  const preferred = list(answers["preferred_locations"], /[\n,]/);
  const allowedPlaces = [...workCountries, ...preferred];
  const allowedCountries = canonicalCountries(allowedPlaces);

  if (job.location && allowedPlaces.length > 0) {
    const location = norm(job.location);
    const named = countriesIn(job.location);
    const mentionsAllowed =
      allowedPlaces.some((place) => ` ${location} `.includes(` ${place} `)) ||
      [...named].some((country) => allowedCountries.has(country));

    if (job.remote) {
      // "Remote" alone, or a region, passes. "Remote - Canada" fails for someone who can only work in Kenya.
      if (named.size > 0 && !mentionsAllowed) return "location";
    } else if (!mentionsAllowed) {
      return "location";
    }
  }

  const minimum = Number(answers["min_salary"]);
  const currency = (answers["salary_currency"] ?? "").trim().toUpperCase();
  if (
    answers["min_salary"] &&
    Number.isFinite(minimum) &&
    job.payMax !== null &&
    job.payCurrency?.toUpperCase() === currency &&
    job.payMax < minimum
  ) {
    return "pay";
  }

  return "pass";
}
