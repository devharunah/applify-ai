// A live, read-only check, run by hand. For sites that publish no question list it opens a few
// real application pages and reads the questions off them. It types nothing, uploads nothing
// and presses nothing.
// Run: pnpm exec tsx scripts/page-read-check.ts lever palantir matchgroup
import { chromium } from "playwright";

import type { FormField } from "@/lib/apply/types";
import { fetchCompanyJobs, networkFetcher } from "@/lib/jobs/sources";
import type { Platform } from "@/lib/jobs/types";

import { readAshbyFields } from "../worker/adapters/ashby";
import { readLeverFields } from "../worker/adapters/lever";

const READERS: Partial<
  Record<Platform, (page: import("playwright").Page) => Promise<FormField[]>>
> = {
  lever: readLeverFields,
  ashby: readAshbyFields,
};

async function main() {
  const [platform, ...tokens] = process.argv.slice(2) as [Platform, ...string[]];
  const read = READERS[platform];
  if (!read) throw new Error(`No page reader for ${platform}`);

  const browser = await chromium.launch();
  for (const boardToken of tokens) {
    const page = await browser.newPage();
    try {
      const [job] = await fetchCompanyJobs({ platform, boardToken }, networkFetcher);
      if (!job) throw new Error("no open jobs");
      await page.goto(job.applyUrl, { waitUntil: "domcontentloaded", timeout: 45_000 });
      await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => undefined);

      const fields = await read(page);
      const count = (type: string) => fields.filter((field) => field.type === type).length;
      const required = fields.filter((field) => field.required).length;
      const noOptions = fields.filter(
        (field) =>
          (field.type === "select" || field.type === "multiselect") && !field.options?.length,
      ).length;
      console.log(
        `${boardToken}: fields=${fields.length} required=${required} text=${count("text") + count("textarea")} choice=${count("select") + count("multiselect")} file=${count("file")} location=${count("autocomplete")} choiceWithoutOptions=${noOptions}`,
      );
    } catch (error) {
      console.log(`${boardToken}: ${error instanceof Error ? error.message.slice(0, 160) : error}`);
    }
    await page.close();
  }
  await browser.close();
}

main().then(
  () => process.exit(0),
  (error) => {
    console.error(error);
    process.exit(1);
  },
);
