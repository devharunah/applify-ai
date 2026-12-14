import type { AiClient } from "@/lib/ai";
import { type Profile, profileSchema } from "@/lib/profile/schema";

import { parseResumeOffline } from "./offline";

/** `ai_failed`: an OpenAI key is set but the call failed, so basic rules read the resume instead. */
export type ParseMethod = "ai" | "offline" | "ai_failed";

export interface ParsedResume {
  profile: Profile;
  method: ParseMethod;
}

export const RESUME_SYSTEM_PROMPT = `You turn the text of a resume into structured data.

Rules:
- Copy only what the resume says. Never add a skill, employer, qualification, date or number that is not written there.
- If something is not stated, use null (or an empty list). Do not guess.
- Keep dates as written, for example "March 2021" or "Present".
- skills: only skills named in the resume, each as a short phrase, no duplicates.
- yearsOfExperience: the span from the earliest role start to the latest role end, as a whole number; null if there are no dated roles.
- seniority: your estimate from the titles held and the years of experience. seniorityReason: one short sentence saying what in the resume supports it.`;

/** Long resumes are rare; this keeps a pasted novel from becoming a large bill. */
const MAX_RESUME_CHARS = 30_000;

export async function parseResume(text: string, ai: AiClient | null): Promise<ParsedResume> {
  if (!ai) return { profile: parseResumeOffline(text), method: "offline" };

  try {
    const profile = await ai.structured({
      model: "smart",
      name: "resume_profile",
      system: RESUME_SYSTEM_PROMPT,
      user: `Resume text:\n\n${text.slice(0, MAX_RESUME_CHARS)}`,
      schema: profileSchema,
    });
    return { profile, method: "ai" };
  } catch (error) {
    // A wrong model name, an outage or a timeout must not lose the upload: the file was fine.
    console.error("AI resume reading failed", error instanceof Error ? error.message : error);
    return { profile: parseResumeOffline(text), method: "ai_failed" };
  }
}
