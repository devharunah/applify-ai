import { z } from "zod";

import type { AiClient } from "@/lib/ai";
import type { Profile } from "@/lib/profile/schema";

export const SKILL_GROUPS = [
  "Languages",
  "Frameworks and libraries",
  "Cloud and DevOps",
  "Data",
  "Tools",
  "Other",
] as const;

export type SkillGroup = (typeof SKILL_GROUPS)[number];

export const refinementOutputSchema = z.object({
  headline: z.string().nullable(),
  summary: z.string().nullable(),
  skillGroups: z.array(z.object({ group: z.enum(SKILL_GROUPS), skills: z.array(z.string()) })),
  /** One entry per role, in the same order as the roles given. */
  roleHighlights: z.array(z.array(z.string())),
  suggestedRoles: z.array(z.object({ title: z.string(), reason: z.string() })),
});

export type RefinementOutput = z.infer<typeof refinementOutputSchema>;

/** What is kept next to the refined profile: the extras the profile shape has no room for. */
export interface Refinement {
  skillGroups: { group: SkillGroup; skills: string[] }[];
  suggestedRoles: { title: string; reason: string }[];
  /** Skills the model offered that the resume does not support. They were dropped. */
  droppedSkills: number;
}

export const REFINE_SYSTEM_PROMPT = `You tidy a resume that has already been read into structured data.

Rules, in order of importance:
- Never add anything. No skill, employer, qualification, date, number or achievement that is not in the data or the resume text. If unsure, leave it out.
- Skills: use the standard name ("ReactJS", "react.js" -> "React"; "node" -> "Node.js"; "postgres" -> "PostgreSQL"). Merge duplicates. Put each in one group.
- headline: one short line, a job title plus the main stack, built only from the resume.
- summary: two or three plain sentences in the first person without "I". Only facts from the resume.
- roleHighlights: for each role, in the same order, the same achievements rewritten as short lines that start with a past-tense verb. Keep every number exactly as written. Same count or fewer, never more.
- suggestedRoles: two to four job titles this person could apply for now, given their skills and level, each with one short reason taken from the resume.`;

/** Lower case, letters and digits only, so "React.js", "ReactJS" and "reactjs" compare equal. */
const compact = (text: string) => text.toLowerCase().replace(/[^a-z0-9+#]/g, "");

const words = (text: string) =>
  ` ${text
    .toLowerCase()
    .replace(/[^a-z0-9+#.]+/g, " ")
    .trim()} `;

/**
 * True when the resume supports this skill: it matches a skill already read, or its name
 * appears in the resume text. Short names (C, R, Go) must appear as a whole word.
 */
export function skillIsSupported(
  skill: string,
  originalSkills: string[],
  resumeText: string,
): boolean {
  const key = compact(skill);
  if (!key) return false;
  if (key.length < 3) return words(resumeText).includes(` ${skill.toLowerCase().trim()} `);

  const textKey = compact(resumeText);
  return (
    textKey.includes(key) ||
    originalSkills.some((original) => {
      const other = compact(original);
      return other.length >= 3 && (other.includes(key) || key.includes(other));
    })
  );
}

/** "React", "React.js" and "reactjs" are one skill; so are "Node.js" and "Node js". */
const dedupeKey = (skill: string) => compact(skill).replace(/(.{3,})js$/, "$1");

/** Every number in the new text must already be in the resume, or the old text is kept. */
function keepsNumbers(candidate: string, resumeText: string): boolean {
  const numbers = candidate.match(/\d+(?:[.,]\d+)?/g) ?? [];
  return numbers.every((number) => resumeText.includes(number));
}

/**
 * Merges the model's tidy-up into the profile it was given, keeping only what the resume
 * supports. Names, contact details, employers, dates and education are never touched.
 */
export function applyRefinement(
  raw: Profile,
  resumeText: string,
  output: RefinementOutput,
): { profile: Profile; refinement: Refinement } {
  const seen = new Set<string>();
  let droppedSkills = 0;

  const skillGroups = output.skillGroups
    .map(({ group, skills }) => ({
      group,
      skills: skills
        .map((skill) => skill.trim())
        .filter((skill) => {
          if (!skill) return false;
          if (!skillIsSupported(skill, raw.skills, resumeText)) {
            droppedSkills++;
            return false;
          }
          const key = dedupeKey(skill);
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        }),
    }))
    .filter((entry) => entry.skills.length > 0);

  // Tidying may rename or merge a skill, never lose one: anything left out goes under "Other".
  // "postgres" is covered by "PostgreSQL": one name holding the other counts.
  const covered = (key: string) =>
    [...seen].some(
      (kept) =>
        kept === key ||
        (key.length >= 3 && kept.length >= 3 && (kept.includes(key) || key.includes(kept))),
    );
  const leftOut = raw.skills
    .map((skill) => skill.trim())
    .filter((skill) => {
      const key = dedupeKey(skill);
      if (!skill || covered(key)) return false;
      seen.add(key);
      return true;
    });
  if (leftOut.length > 0) {
    const other = skillGroups.find((entry) => entry.group === "Other");
    if (other) other.skills = [...other.skills, ...leftOut];
    else skillGroups.push({ group: "Other", skills: leftOut });
  }

  const refinedSkills = skillGroups.flatMap((entry) => entry.skills);
  const safeText = (candidate: string | null, fallback: string | null) =>
    candidate && keepsNumbers(candidate, resumeText) ? candidate.trim() : fallback;

  const roles = raw.roles.map((role, index) => {
    const lines = output.roleHighlights[index];
    if (!lines || lines.length === 0 || lines.length > role.highlights.length + 1) return role;
    if (!lines.every((line) => keepsNumbers(line, resumeText))) return role;
    return { ...role, highlights: lines.map((line) => line.trim()).filter(Boolean) };
  });

  return {
    profile: {
      ...raw,
      headline: safeText(output.headline, raw.headline),
      summary: safeText(output.summary, raw.summary),
      // A tidy-up that lost every skill is worse than none.
      skills: refinedSkills.length > 0 ? refinedSkills : raw.skills,
      roles,
    },
    refinement: {
      skillGroups,
      suggestedRoles: output.suggestedRoles
        .map((role) => ({
          title: role.title.trim(),
          // A reason that brings a number the resume does not have is not shown.
          reason: keepsNumbers(role.reason, resumeText) ? role.reason.trim() : "",
        }))
        .filter((role) => role.title)
        .slice(0, 4),
      droppedSkills,
    },
  };
}

/** Sends only what tidying needs: never the email, phone or address. */
function forRefining(raw: Profile) {
  return {
    headline: raw.headline,
    summary: raw.summary,
    seniority: raw.seniority,
    yearsOfExperience: raw.yearsOfExperience,
    skills: raw.skills,
    roles: raw.roles.map((role) => ({
      title: role.title,
      employer: role.employer,
      startDate: role.startDate,
      endDate: role.endDate,
      highlights: role.highlights,
    })),
    education: raw.education.map((entry) => ({ degree: entry.degree, field: entry.field })),
    certifications: raw.certifications,
  };
}

const MAX_RESUME_CHARS = 30_000;

/**
 * The second AI pass: standard skill names, a cleaner headline, summary and highlights, and
 * roles to search for. Returns null without AI or if the call fails; the raw reading stands.
 */
export async function refineProfile(
  raw: Profile,
  resumeText: string,
  ai: AiClient | null,
): Promise<{ profile: Profile; refinement: Refinement } | null> {
  if (!ai) return null;
  try {
    const output = await ai.structured({
      model: "smart",
      name: "resume_refinement",
      system: REFINE_SYSTEM_PROMPT,
      user: `Structured data:\n${JSON.stringify(forRefining(raw))}\n\nResume text:\n${resumeText.slice(0, MAX_RESUME_CHARS)}`,
      schema: refinementOutputSchema,
    });
    return applyRefinement(raw, resumeText, output);
  } catch (error) {
    console.error("Refining the profile failed", error instanceof Error ? error.message : error);
    return null;
  }
}
