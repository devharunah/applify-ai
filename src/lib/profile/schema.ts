import { z } from "zod";

export const SENIORITY_LEVELS = ["intern", "junior", "mid", "senior", "lead", "executive"] as const;

const roleSchema = z.object({
  title: z.string(),
  employer: z.string(),
  startDate: z.string().nullable(),
  endDate: z.string().nullable(),
  highlights: z.array(z.string()),
});

const educationSchema = z.object({
  school: z.string(),
  degree: z.string().nullable(),
  field: z.string().nullable(),
  endDate: z.string().nullable(),
});

/**
 * The structured resume. Every field is required and "unknown" is `null` or an empty list, which
 * is the shape OpenAI structured outputs need and also what the review screen edits.
 */
export const profileSchema = z.object({
  fullName: z.string().nullable(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  location: z.string().nullable(),
  headline: z.string().nullable(),
  summary: z.string().nullable(),
  links: z.array(z.string()),
  roles: z.array(roleSchema),
  education: z.array(educationSchema),
  skills: z.array(z.string()),
  certifications: z.array(z.string()),
  languages: z.array(z.string()),
  yearsOfExperience: z.number().nullable(),
  seniority: z.enum(SENIORITY_LEVELS).nullable(),
  seniorityReason: z.string().nullable(),
});

export type Profile = z.infer<typeof profileSchema>;
export type ProfileRole = z.infer<typeof roleSchema>;
export type ProfileEducation = z.infer<typeof educationSchema>;

export function emptyProfile(): Profile {
  return {
    fullName: null,
    email: null,
    phone: null,
    location: null,
    headline: null,
    summary: null,
    links: [],
    roles: [],
    education: [],
    skills: [],
    certifications: [],
    languages: [],
    yearsOfExperience: null,
    seniority: null,
    seniorityReason: null,
  };
}
