import { z } from "zod";

import type { AiClient } from "@/lib/ai";
import type { Profile } from "@/lib/profile/schema";

import { countriesIn, titleMatches } from "./filters";

export interface ScoreJob {
  title: string;
  companyName: string;
  location: string | null;
  description: string;
}

export interface JobScore {
  score: number;
  reason: string;
  method: "ai" | "offline";
}

export const scoreSchema = z.object({
  score: z.number().int().min(0).max(100),
  reason: z.string(),
  /** Whether the job is open to someone where the candidate can work. */
  eligibility: z.enum(["ok", "restricted", "unknown"]),
});

/** Where the candidate can work. Countries only: never a city or an address. */
export interface WhereTheyWork {
  livesIn?: string[];
  canWorkIn?: string[];
  workMode?: string;
}

/** The countries named in a free-text location such as "Kampala, Uganda". */
export function countriesOf(location: string | null): string[] {
  return location ? [...countriesIn(location)] : [];
}

export const SCORE_SYSTEM_PROMPT = `You judge how well one job fits one candidate.

Give a score from 0 to 100:
- 85-100: the candidate clearly meets the stated requirements and the level fits.
- 65-84: a good fit with one or two gaps.
- 40-64: related work, but real gaps in skills, level or domain.
- 0-39: a different kind of job, or a hard requirement (licence, clearance, degree, years) the profile does not show.

Rules:
- Judge only from the profile given. Do not assume skills or experience it does not list.
- A requirement the profile does not show counts as a gap, not as met. A language or framework the job lists as required (for example Python) that is not in the profile is a real gap.
- eligibility: "restricted" when the job says who may apply and the candidate is not covered, for example "remote, UK residents only", "must be based in the US", or "EMEA time zones" for someone in the Americas. "ok" when the job is open to where the candidate lives or can work. "unknown" when the job does not say.
- reason: two short plain sentences. Say what fits, then the main gap if there is one. If restricted, say who the job is limited to.`;

/** Sends only what scoring needs: never the email, phone or address. */
function profileForScoring(profile: Profile) {
  return {
    headline: profile.headline,
    summary: profile.summary,
    seniority: profile.seniority,
    yearsOfExperience: profile.yearsOfExperience,
    skills: profile.skills,
    certifications: profile.certifications,
    languages: profile.languages,
    roles: profile.roles.map((role) => ({
      title: role.title,
      startDate: role.startDate,
      endDate: role.endDate,
      highlights: role.highlights,
    })),
    education: profile.education.map((entry) => ({ degree: entry.degree, field: entry.field })),
  };
}

const LEVELS = ["intern", "junior", "mid", "senior", "lead", "executive"] as const;

function levelInTitle(title: string): (typeof LEVELS)[number] | null {
  const text = title.toLowerCase();
  if (/\bintern/.test(text)) return "intern";
  if (/\b(junior|jr|graduate|entry)\b/.test(text)) return "junior";
  if (/\b(director|vp|head of|chief)\b/.test(text)) return "executive";
  if (/\b(lead|principal|staff|manager)\b/.test(text)) return "lead";
  if (/\b(senior|sr)\b/.test(text)) return "senior";
  return null;
}

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Scores with plain rules when no OpenAI key is set: title fit, how many listed skills the job
 * mentions, and whether the level lines up. Rough, and labelled as such on screen.
 */
export function scoreJobOffline(job: ScoreJob, profile: Profile, targetRoles: string[]): JobScore {
  const text = `${job.title}\n${job.description}`;
  const matched = profile.skills.filter((skill) =>
    new RegExp(`(^|[^a-z0-9])${escapeRegex(skill.toLowerCase())}($|[^a-z0-9])`, "i").test(text),
  );
  const ownTitles = [profile.headline, ...profile.roles.map((role) => role.title)].filter(
    (title): title is string => Boolean(title),
  );
  const titleFits = titleMatches(job.title, [...targetRoles, ...ownTitles]);

  const jobLevel = levelInTitle(job.title);
  const gap =
    jobLevel && profile.seniority
      ? Math.abs(LEVELS.indexOf(jobLevel) - LEVELS.indexOf(profile.seniority))
      : null;
  const levelPoints = gap === null ? 10 : gap === 0 ? 20 : gap === 1 ? 10 : 0;

  const score =
    (titleFits ? 30 : 0) + Math.round((Math.min(matched.length, 5) / 5) * 50) + levelPoints;

  const parts = [
    matched.length > 0
      ? `Mentions ${matched.length} of your skills (${matched.slice(0, 5).join(", ")}).`
      : "Mentions none of the skills on your resume.",
    titleFits
      ? "The title is close to the roles you want."
      : "The title is not close to the roles you want.",
    gap !== null && gap >= 2
      ? `The level (${jobLevel}) is far from yours (${profile.seniority}).`
      : "",
  ];

  return { score, reason: parts.filter(Boolean).join(" "), method: "offline" };
}

export async function scoreJob(
  job: ScoreJob,
  profile: Profile,
  targetRoles: string[],
  ai: AiClient | null,
  where: WhereTheyWork = {},
): Promise<JobScore> {
  if (!ai) return scoreJobOffline(job, profile, targetRoles);

  const result = await ai.structured({
    model: "fast",
    name: "job_match",
    system: SCORE_SYSTEM_PROMPT,
    user: JSON.stringify({
      candidate: profileForScoring(profile),
      rolesWanted: targetRoles,
      candidateLivesIn: where.livesIn ?? [],
      candidateCanWorkIn: where.canWorkIn ?? [],
      candidateWorkMode: where.workMode ?? "Any",
      job: {
        title: job.title,
        company: job.companyName,
        location: job.location,
        description: job.description.slice(0, 5000),
      },
    }),
    schema: scoreSchema,
  });

  // A job this person may not apply for is no match, however good the fit.
  const score = result.eligibility === "restricted" ? 0 : result.score;
  return { score, reason: result.reason.slice(0, 600), method: "ai" };
}
