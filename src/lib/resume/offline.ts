import {
  type Profile,
  type ProfileEducation,
  type ProfileRole,
  emptyProfile,
} from "@/lib/profile/schema";

/**
 * Reads a resume with plain rules, no AI. It is the fallback when no OpenAI key is set, and it
 * only ever copies what is written: it cannot invent a skill, because it has no imagination.
 */

const SECTION_NAMES: Record<string, string[]> = {
  summary: ["summary", "profile", "about", "about me", "professional summary", "objective"],
  experience: [
    "experience",
    "work experience",
    "employment",
    "employment history",
    "professional experience",
    "work history",
  ],
  education: ["education", "education and training", "academic background"],
  skills: ["skills", "technical skills", "core skills", "key skills"],
  certifications: [
    "certifications",
    "certificates",
    "licences and certifications",
    "licenses and certifications",
  ],
  languages: ["languages"],
};

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const PHONE = /\+?\d[\d\s().-]{6,}\d/;
const LINK = /\b(?:https?:\/\/)?(?:www\.)?[a-z0-9-]+\.(?:com|org|net|io|dev|me|co)\/[^\s|,]+/gi;
const DATE_RANGE =
  /((?:[A-Za-z]{3,9}\.?\s+)?\d{4})\s*(?:-|–|—|to)\s*(present|current|now|(?:[A-Za-z]{3,9}\.?\s+)?\d{4})/i;
const BULLET = /^\s*[-•*·▪]\s+/;

function sectionOf(line: string): string | null {
  const name = line.trim().replace(/:$/, "").toLowerCase();
  for (const [section, names] of Object.entries(SECTION_NAMES)) {
    if (names.includes(name)) return section;
  }
  return null;
}

function splitSections(lines: string[]): { header: string[]; sections: Record<string, string[]> } {
  const header: string[] = [];
  const sections: Record<string, string[]> = {};
  let current: string[] = header;

  for (const line of lines) {
    const section = sectionOf(line);
    if (section) {
      current = sections[section] ??= [];
    } else {
      current.push(line);
    }
  }

  return { header, sections };
}

function splitList(lines: string[]): string[] {
  const items = lines
    .flatMap((line) => line.replace(BULLET, "").split(/[,;•|]/))
    .map((item) => item.replace(/^[^:]{1,25}:\s*/, "").trim())
    .filter((item) => item.length > 0 && item.length <= 60);

  return [...new Set(items)];
}

function splitTitleAndEmployer(line: string): { title: string; employer: string } {
  const separators = [" at ", " @ ", " | ", " — ", " – ", ", ", " - "];
  for (const separator of separators) {
    const index = line.indexOf(separator);
    if (index > 0) {
      return {
        title: line.slice(0, index).trim(),
        employer: line.slice(index + separator.length).trim(),
      };
    }
  }
  return { title: line.trim(), employer: "" };
}

function parseRoles(lines: string[]): ProfileRole[] {
  const roles: ProfileRole[] = [];
  let pendingHeader: string | null = null;
  let current: ProfileRole | null = null;

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;

    if (BULLET.test(line)) {
      current?.highlights.push(line.replace(BULLET, ""));
      continue;
    }

    const dates = DATE_RANGE.exec(line);
    if (dates) {
      // The heading is either on this line before the dates, or on the line above.
      const inline = line
        .slice(0, dates.index)
        .replace(/[\s,(|–-]+$/, "")
        .trim();
      const heading = inline || pendingHeader || "";
      current = {
        ...splitTitleAndEmployer(heading),
        startDate: dates[1] ?? null,
        endDate: dates[2] ?? null,
        highlights: [],
      };
      roles.push(current);
      pendingHeader = null;
      continue;
    }

    pendingHeader = line;
  }

  return roles;
}

function parseEducation(lines: string[]): ProfileEducation[] {
  const entries: ProfileEducation[] = [];

  for (const raw of lines) {
    const line = raw.replace(BULLET, "").trim();
    if (!line) continue;

    const year = /\b(19|20)\d{2}\b/.exec(line)?.[0] ?? null;
    const isDegreeLine =
      /\b(bsc|ba|b\.?eng|msc|ma|mba|phd|bachelor|master|diploma|degree|certificate)\b/i.test(line);

    if (isDegreeLine) {
      const [degreePart, ...rest] = line.split(/,| - | – | at /);
      const school = rest
        .join(",")
        .replace(/\b(19|20)\d{2}\b/g, "")
        .replace(/[\s,()-]+$/, "")
        .trim();
      const degree = (degreePart ?? line).trim();
      const inAt = degree.toLowerCase().lastIndexOf(" in ");
      const field =
        inAt > 0 ? degree.slice(inAt + 4).trim() : (/\bof\s+(.+)$/i.exec(degree)?.[1] ?? null);
      entries.push({ school, degree, field, endDate: year });
    } else if (year && entries.length > 0) {
      const last = entries[entries.length - 1];
      if (last && !last.endDate) last.endDate = year;
    }
  }

  return entries;
}

function yearOf(date: string | null, now: Date): number | null {
  if (!date) return null;
  if (/present|current|now/i.test(date)) return now.getFullYear();
  const match = /\d{4}/.exec(date);
  return match ? Number(match[0]) : null;
}

function estimateSeniority(
  headline: string | null,
  years: number | null,
): Pick<Profile, "seniority" | "seniorityReason"> {
  const title = headline?.toLowerCase() ?? "";
  const byTitle: [RegExp, NonNullable<Profile["seniority"]>][] = [
    [/\b(chief|vp|vice president|director|head of)\b/, "executive"],
    [/\b(lead|principal|staff|manager)\b/, "lead"],
    [/\bsenior|\bsr\b/, "senior"],
    [/\bjunior|\bjr\b|graduate|entry/, "junior"],
    [/\bintern/, "intern"],
  ];

  for (const [pattern, level] of byTitle) {
    if (pattern.test(title)) {
      return { seniority: level, seniorityReason: `The resume headline says "${headline}".` };
    }
  }

  if (years === null) return { seniority: null, seniorityReason: null };

  const level = years < 2 ? "junior" : years < 5 ? "mid" : years < 10 ? "senior" : "lead";
  return { seniority: level, seniorityReason: `About ${years} years of experience listed.` };
}

export function parseResumeOffline(text: string, now = new Date()): Profile {
  const lines = text
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.trimEnd());
  const { header, sections } = splitSections(lines);
  const headerLines = header.map((line) => line.trim()).filter(Boolean);
  const headerText = headerLines.join("\n");
  const profile = emptyProfile();

  const isContact = (line: string) => EMAIL.test(line) || PHONE.test(line) || LINK.test(line);
  LINK.lastIndex = 0;

  profile.fullName =
    headerLines.find((line) => !isContact(line) && line.split(/\s+/).length <= 5) ?? null;
  LINK.lastIndex = 0;
  profile.email = EMAIL.exec(headerText)?.[0] ?? EMAIL.exec(text)?.[0] ?? null;
  profile.phone = PHONE.exec(headerText)?.[0]?.trim() ?? null;
  profile.links = [...new Set(text.match(LINK) ?? [])];

  const afterName = headerLines.slice(
    profile.fullName ? headerLines.indexOf(profile.fullName) + 1 : 0,
  );
  LINK.lastIndex = 0;
  profile.headline =
    afterName.find((line) => !isContact(line) && !/\d/.test(line) && line.length <= 80) ?? null;
  LINK.lastIndex = 0;

  // Location: the piece of a contact line that is not an email, phone or link.
  for (const line of headerLines) {
    if (!line.includes("|") && !line.includes("•")) continue;
    const piece = line
      .split(/[|•]/)
      .map((part) => part.trim())
      .find((part) => part && !EMAIL.test(part) && !PHONE.test(part) && !/\.\w{2,}\//.test(part));
    if (piece) {
      profile.location = piece;
      break;
    }
  }

  profile.summary =
    sections["summary"]
      ?.map((line) => line.trim())
      .filter(Boolean)
      .join(" ") || null;
  profile.roles = parseRoles(sections["experience"] ?? []);
  profile.education = parseEducation(sections["education"] ?? []);
  profile.skills = splitList(sections["skills"] ?? []);
  profile.certifications = (sections["certifications"] ?? [])
    .map((line) => line.replace(BULLET, "").trim())
    .filter(Boolean);
  profile.languages = splitList(sections["languages"] ?? []);

  const starts = profile.roles.map((role) => yearOf(role.startDate, now)).filter((y) => y !== null);
  const ends = profile.roles.map((role) => yearOf(role.endDate, now)).filter((y) => y !== null);
  profile.yearsOfExperience =
    starts.length > 0 && ends.length > 0 ? Math.max(...ends) - Math.min(...starts) : null;

  Object.assign(profile, estimateSeniority(profile.headline, profile.yearsOfExperience));

  return profile;
}
