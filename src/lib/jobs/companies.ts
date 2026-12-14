import type { CompanyRef } from "./types";

/**
 * The starting list of company job boards. Each one answered with open jobs on 14 December 2026.
 * It is a default, not a recommendation: edit it to suit the field you are searching in.
 */
export const SEED_COMPANIES: CompanyRef[] = [
  { platform: "greenhouse", boardToken: "gitlab", name: "GitLab" },
  { platform: "greenhouse", boardToken: "cloudflare", name: "Cloudflare" },
  { platform: "greenhouse", boardToken: "figma", name: "Figma" },
  { platform: "greenhouse", boardToken: "discord", name: "Discord" },
  { platform: "greenhouse", boardToken: "dropbox", name: "Dropbox" },
  { platform: "greenhouse", boardToken: "duolingo", name: "Duolingo" },
  { platform: "greenhouse", boardToken: "airtable", name: "Airtable" },
  { platform: "greenhouse", boardToken: "vercel", name: "Vercel" },
  { platform: "greenhouse", boardToken: "canonical", name: "Canonical" },
  { platform: "greenhouse", boardToken: "monzo", name: "Monzo" },
  { platform: "greenhouse", boardToken: "wise", name: "Wise" },
  { platform: "greenhouse", boardToken: "asana", name: "Asana" },
  { platform: "greenhouse", boardToken: "twilio", name: "Twilio" },
  { platform: "greenhouse", boardToken: "intercom", name: "Intercom" },
  { platform: "lever", boardToken: "palantir", name: "Palantir" },
  { platform: "lever", boardToken: "octoenergy", name: "Octopus Energy" },
  { platform: "lever", boardToken: "matchgroup", name: "Match Group" },
  { platform: "lever", boardToken: "outreach", name: "Outreach" },
  { platform: "lever", boardToken: "veepee", name: "Veepee" },
  { platform: "lever", boardToken: "zoox", name: "Zoox" },
  { platform: "ashby", boardToken: "linear", name: "Linear" },
  { platform: "ashby", boardToken: "notion", name: "Notion" },
  { platform: "ashby", boardToken: "supabase", name: "Supabase" },
  { platform: "ashby", boardToken: "posthog", name: "PostHog" },
  { platform: "ashby", boardToken: "ramp", name: "Ramp" },
  { platform: "ashby", boardToken: "replit", name: "Replit" },
  { platform: "ashby", boardToken: "sanity", name: "Sanity" },
  { platform: "ashby", boardToken: "elevenlabs", name: "ElevenLabs" },
  { platform: "ashby", boardToken: "modal", name: "Modal" },
  { platform: "ashby", boardToken: "zapier", name: "Zapier" },
  { platform: "ashby", boardToken: "resend", name: "Resend" },
  { platform: "ashby", boardToken: "railway", name: "Railway" },
];

/** Made-up boards served from fixtures/feeds, used by the browser tests. */
export const FIXTURE_COMPANIES: CompanyRef[] = [
  { platform: "greenhouse", boardToken: "example-gh", name: "Example Greenhouse Co" },
  { platform: "lever", boardToken: "example-lever", name: "Example Lever Co" },
  { platform: "ashby", boardToken: "example-ashby", name: "Example Ashby Co" },
];
