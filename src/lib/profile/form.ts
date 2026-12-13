import { type Profile, SENIORITY_LEVELS, profileSchema } from "./schema";

const text = (form: FormData, name: string): string | null => {
  const value = form.get(name);
  return typeof value === "string" && value.trim() ? value.trim() : null;
};

/** One item per line, or comma-separated on a single line. */
const list = (form: FormData, name: string, splitCommas: boolean): string[] => {
  const value = form.get(name);
  if (typeof value !== "string") return [];

  const items = value
    .split(splitCommas ? /[\n,]/ : /\n/)
    .map((item) => item.trim())
    .filter(Boolean);

  return [...new Set(items)];
};

/** Collects `prefix.0.field`, `prefix.1.field`… until an index has no fields at all. */
function rows(form: FormData, prefix: string, fields: string[]): Record<string, string | null>[] {
  const result: Record<string, string | null>[] = [];

  for (let index = 0; index < 50; index++) {
    if (!fields.some((field) => form.has(`${prefix}.${index}.${field}`))) break;
    result.push(
      Object.fromEntries(fields.map((field) => [field, text(form, `${prefix}.${index}.${field}`)])),
    );
  }

  return result;
}

/** Turns the profile review form into a Profile. Rows left blank are dropped. */
export function profileFromForm(form: FormData): Profile {
  const years = Number(text(form, "yearsOfExperience"));
  const seniority = text(form, "seniority");

  return profileSchema.parse({
    fullName: text(form, "fullName"),
    email: text(form, "email"),
    phone: text(form, "phone"),
    location: text(form, "location"),
    headline: text(form, "headline"),
    summary: text(form, "summary"),
    links: list(form, "links", false),
    roles: rows(form, "roles", ["title", "employer", "startDate", "endDate", "highlights"])
      .filter((row) => row["title"] || row["employer"])
      .map((row) => ({
        title: row["title"] ?? "",
        employer: row["employer"] ?? "",
        startDate: row["startDate"] ?? null,
        endDate: row["endDate"] ?? null,
        highlights: (row["highlights"] ?? "")
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean),
      })),
    education: rows(form, "education", ["school", "degree", "field", "endDate"])
      .filter((row) => row["school"] || row["degree"])
      .map((row) => ({
        school: row["school"] ?? "",
        degree: row["degree"] ?? null,
        field: row["field"] ?? null,
        endDate: row["endDate"] ?? null,
      })),
    skills: list(form, "skills", true),
    certifications: list(form, "certifications", false),
    languages: list(form, "languages", true),
    yearsOfExperience:
      text(form, "yearsOfExperience") !== null &&
      Number.isFinite(years) &&
      years >= 0 &&
      years <= 70
        ? Math.round(years)
        : null,
    seniority: (SENIORITY_LEVELS as readonly string[]).includes(seniority ?? "") ? seniority : null,
    seniorityReason: text(form, "seniorityReason"),
  });
}
