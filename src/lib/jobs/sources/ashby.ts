import { z } from "zod";

import { clip, htmlToText, looksRemote } from "../text";
import type { NormalizedJob } from "../types";

const feedSchema = z.object({
  jobs: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      location: z.string().nullish(),
      isRemote: z.boolean().nullish(),
      isListed: z.boolean().nullish(),
      descriptionPlain: z.string().nullish(),
      descriptionHtml: z.string().nullish(),
      jobUrl: z.string(),
      applyUrl: z.string().nullish(),
      compensation: z
        .object({
          summaryComponents: z
            .array(
              z.object({
                compensationType: z.string().nullish(),
                interval: z.string().nullish(),
                currencyCode: z.string().nullish(),
                minValue: z.number().nullish(),
                maxValue: z.number().nullish(),
              }),
            )
            .nullish(),
        })
        .nullish(),
    }),
  ),
});

export const ashbyFeedUrl = (token: string) =>
  `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(token)}?includeCompensation=true`;

export function parseAshby(json: unknown): NormalizedJob[] {
  return feedSchema
    .parse(json)
    .jobs.filter((job) => job.isListed !== false)
    .map((job) => {
      const location = job.location?.trim() || null;
      const salary = job.compensation?.summaryComponents?.find(
        (part) => part.compensationType === "Salary" && /year/i.test(part.interval ?? ""),
      );

      return {
        platform: "ashby",
        externalId: job.id,
        title: job.title.trim(),
        location,
        remote: job.isRemote === true || looksRemote(location),
        description: clip(job.descriptionPlain?.trim() || htmlToText(job.descriptionHtml ?? "")),
        payMin: salary?.minValue ?? null,
        payMax: salary?.maxValue ?? null,
        payCurrency: salary?.currencyCode ?? null,
        applyUrl: job.applyUrl ?? `${job.jobUrl}/application`,
      };
    });
}
