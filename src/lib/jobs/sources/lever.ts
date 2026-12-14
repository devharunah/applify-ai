import { z } from "zod";

import { clip, htmlToText, looksRemote } from "../text";
import type { NormalizedJob } from "../types";

const feedSchema = z.array(
  z.object({
    id: z.string(),
    text: z.string(),
    hostedUrl: z.string(),
    applyUrl: z.string().nullish(),
    workplaceType: z.string().nullish(),
    categories: z.object({ location: z.string().nullish() }).nullish(),
    descriptionPlain: z.string().nullish(),
    additionalPlain: z.string().nullish(),
    lists: z.array(z.object({ text: z.string(), content: z.string() })).nullish(),
    salaryRange: z
      .object({
        min: z.number().nullish(),
        max: z.number().nullish(),
        currency: z.string().nullish(),
        interval: z.string().nullish(),
      })
      .nullish(),
  }),
);

export const leverFeedUrl = (token: string) =>
  `https://api.lever.co/v0/postings/${encodeURIComponent(token)}?mode=json`;

export function parseLever(json: unknown): NormalizedJob[] {
  return feedSchema.parse(json).map((job) => {
    const location = job.categories?.location?.trim() || null;
    const lists = (job.lists ?? []).map((list) => `${list.text}\n${htmlToText(list.content)}`);
    // Only yearly figures are comparable with the minimum salary the user gives.
    const yearly = /year|annual/i.test(job.salaryRange?.interval ?? "");

    return {
      platform: "lever",
      externalId: job.id,
      title: job.text.trim(),
      location,
      remote: job.workplaceType === "remote" || looksRemote(location),
      description: clip(
        [job.descriptionPlain, ...lists, job.additionalPlain].filter(Boolean).join("\n\n").trim(),
      ),
      payMin: yearly ? (job.salaryRange?.min ?? null) : null,
      payMax: yearly ? (job.salaryRange?.max ?? null) : null,
      payCurrency: yearly ? (job.salaryRange?.currency ?? null) : null,
      applyUrl: job.applyUrl ?? `${job.hostedUrl}/apply`,
    };
  });
}
