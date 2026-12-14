import { z } from "zod";

import { clip, decodeEntities, htmlToText, looksRemote } from "../text";
import type { NormalizedJob } from "../types";

const feedSchema = z.object({
  jobs: z.array(
    z.object({
      id: z.number(),
      title: z.string(),
      absolute_url: z.string(),
      location: z.object({ name: z.string().nullish() }).nullish(),
      content: z.string().nullish(),
    }),
  ),
});

export const greenhouseFeedUrl = (token: string) =>
  `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(token)}/jobs?content=true`;

export function parseGreenhouse(json: unknown): NormalizedJob[] {
  return feedSchema.parse(json).jobs.map((job) => {
    const location = job.location?.name?.trim() || null;

    return {
      platform: "greenhouse",
      externalId: String(job.id),
      title: job.title.trim(),
      location,
      remote: looksRemote(location),
      // Greenhouse sends the description as HTML that has itself been entity-encoded.
      description: clip(htmlToText(decodeEntities(job.content ?? ""))),
      payMin: null,
      payMax: null,
      payCurrency: null,
      applyUrl: job.absolute_url,
    };
  });
}
