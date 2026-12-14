// A live, read-only check, run by hand. For a few real Greenhouse jobs it reads the published
// questions, opens the hosted form, and confirms each field the planner would fill can be found.
// It types nothing, uploads nothing and presses nothing.
// Run: pnpm exec tsx scripts/greenhouse-locate-check.ts gitlab cloudflare figma
import { chromium } from "playwright";

import {
  greenhouseFormUrl,
  greenhouseQuestionsUrl,
  parseGreenhouseQuestions,
} from "@/lib/apply/greenhouse";
import { greenhouseFeedUrl } from "@/lib/jobs/sources/greenhouse";

async function main() {
  const tokens = process.argv.slice(2);
  const browser = await chromium.launch();

  for (const token of tokens) {
    const feed = (await (
      await fetch(greenhouseFeedUrl(token).replace("?content=true", ""))
    ).json()) as { jobs: { id: number }[] };
    const jobId = String(feed.jobs[0]?.id);
    const fields = parseGreenhouseQuestions(
      await (await fetch(greenhouseQuestionsUrl(token, jobId))).json(),
    );

    const page = await browser.newPage();
    await page.goto(greenhouseFormUrl(token, jobId), { waitUntil: "networkidle" });
    const hosted = new URL(page.url()).hostname === "job-boards.greenhouse.io";

    const missing: string[] = [];
    let dropdownsOk = 0;
    for (const field of fields) {
      const target = page.locator(`[id="${field.id}"]`);
      if ((await target.count()) === 0) missing.push(`${field.id} (${field.type})`);
      else if (field.type === "select" && (await target.getAttribute("role")) === "combobox")
        dropdownsOk++;
    }

    const selects = fields.filter((field) => field.type === "select").length;
    const submit = await page.locator('form button[type="submit"]').count();
    const types = [...new Set(fields.map((field) => field.type))].join(",");
    console.log(
      `${token} job ${jobId}: hosted=${hosted} fields=${fields.length} found=${fields.length - missing.length} dropdowns=${dropdownsOk}/${selects} submitButton=${submit} types=${types}${missing.length ? ` MISSING: ${missing.join("; ")}` : ""}`,
    );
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
