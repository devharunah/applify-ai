import Link from "next/link";

import {
  Badge,
  Card,
  Notice,
  PageHeader,
  buttonClass,
  secondaryButtonClass,
} from "@/components/ui";
import { requireUser } from "@/lib/auth/current-user";
import { getDb } from "@/lib/db";
import { discoveredCount } from "@/lib/jobs/discover";
import { jobCountsByCompany } from "@/lib/jobs/repo";
import { FILTER_LABELS, type FilterResult } from "@/lib/match/filters";
import { filterCounts } from "@/lib/match/run-filters";
import { listRankedJobs, scoredCount } from "@/lib/match/run-scoring";
import { getAnswers } from "@/lib/questions/repo";

export const dynamic = "force-dynamic";

/** Below this a job is a poor fit; it is listed only on request. */
const WEAK_MATCH = 40;

function pay(job: { payMin: number | null; payMax: number | null; payCurrency: string | null }) {
  if (job.payMax === null) return null;
  const format = (value: number) => value.toLocaleString("en-US");
  const range =
    job.payMin !== null && job.payMin !== job.payMax
      ? `${format(job.payMin)}–${format(job.payMax)}`
      : format(job.payMax);
  return `${job.payCurrency ?? ""} ${range}`.trim();
}

export default async function JobsPage({
  searchParams,
}: {
  searchParams: Promise<{
    refreshed?: string;
    failed?: string;
    scored?: string;
    scoreFailed?: string;
    blocked?: string;
    queued?: string;
    queueBlocked?: string;
    all?: string;
  }>;
}) {
  const { refreshed, failed, scored, scoreFailed, blocked, queued, queueBlocked, all } =
    await searchParams;
  const showWeak = all === "1";
  const { id: userId } = await requireUser();
  const db = await getDb();
  const [companies, verdicts, ranked, answers, scoredTotal, discovered] = await Promise.all([
    jobCountsByCompany(db),
    filterCounts(db, userId),
    listRankedJobs(db, userId, 50, showWeak ? 0 : WEAK_MATCH),
    getAnswers(db, userId),
    scoredCount(db, userId),
    discoveredCount(db),
  ]);
  const total = companies.reduce((sum, company) => sum + company.jobs, 0);
  const threshold = Number(answers["min_match_score"] ?? 75);
  const unscored = (verdicts["pass"] ?? 0) - scoredTotal;
  const usingAi = Boolean(process.env["OPENAI_API_KEY"]);

  return (
    <>
      <PageHeader
        title="Jobs"
        lead="Open roles pulled from company career pages on Greenhouse, Lever and Ashby, ranked by how well they fit you."
      />

      {refreshed ? <Notice tone="success">Refreshed: {refreshed} open jobs found.</Notice> : null}
      {failed ? (
        <Notice tone="warn">
          {failed} company board(s) could not be read this time. Their jobs were left as they were.
        </Notice>
      ) : null}
      {scored ? <Notice tone="success">Scored {scored} jobs.</Notice> : null}
      {queued ? (
        <Notice tone="success">
          Queued {queued} job(s). The worker fills them in dry-run: nothing is submitted.
        </Notice>
      ) : null}
      {queueBlocked ? (
        <Notice tone="danger">
          {queueBlocked === "no_profile"
            ? "Upload a resume before queueing applications."
            : "Finish the questions before queueing applications."}
        </Notice>
      ) : null}
      {scoreFailed ? (
        <Notice tone="warn">
          {scoreFailed} job(s) could not be scored. Press Score jobs to try them again.
        </Notice>
      ) : null}
      {blocked ? (
        <Notice tone="danger">
          Upload a resume first, so there is a profile to match against.
        </Notice>
      ) : null}
      {!usingAi && ranked.length > 0 ? (
        <Notice tone="warn">
          Scores below come from basic rules because no OpenAI key is set. Treat them as rough.
        </Notice>
      ) : null}

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <p className="text-sm text-ink-muted">
            <span className="text-2xl font-semibold text-ink" data-testid="job-total">
              {total}
            </span>{" "}
            open jobs across {companies.length} companies
            {discovered > 0 ? (
              <span data-testid="discovered">
                {" "}
                ({discovered} found through{" "}
                <a href="https://himalayas.app" className="text-primary hover:underline">
                  Himalayas
                </a>{" "}
                and{" "}
                <a href="https://remotive.com" className="text-primary hover:underline">
                  Remotive
                </a>
                )
              </span>
            ) : null}
            {unscored > 0 ? (
              <>
                {" · "}
                <span data-testid="unscored">{unscored}</span> waiting for a score
              </>
            ) : null}
          </p>
          <div className="flex gap-2">
            <form action="/api/jobs/refresh" method="post">
              <button type="submit" className={secondaryButtonClass}>
                Refresh jobs
              </button>
            </form>
            <form action="/api/jobs/score" method="post">
              <button type="submit" className={secondaryButtonClass}>
                Score jobs
              </button>
            </form>
            <form action="/api/applications/queue" method="post">
              <button type="submit" className={buttonClass}>
                Queue matches
              </button>
            </form>
          </div>
        </div>
      </Card>

      {ranked.length > 0 ? (
        <Card className="mt-4">
          <h2 className="mb-1 text-base font-medium text-ink">Best matches</h2>
          <p className="mb-3 text-xs text-ink-tertiary">
            Jobs scoring {threshold} or more qualify for applying.{" "}
            <Link
              href={showWeak ? "/jobs" : "/jobs?all=1"}
              className="text-primary hover:underline"
            >
              {showWeak ? "Hide weaker matches" : `Show weaker matches (below ${WEAK_MATCH})`}
            </Link>
          </p>
          <ol className="divide-y divide-hairline" data-testid="ranked-jobs">
            {ranked.map((job) => (
              <li key={job.id} className="flex gap-4 py-3.5">
                <span
                  className="w-10 shrink-0 pt-0.5 text-right font-mono text-lg font-semibold text-ink"
                  data-testid="score"
                >
                  {job.score}
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-ink">
                    <a
                      href={job.applyUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="hover:underline"
                    >
                      {job.title}
                    </a>{" "}
                    <span className="font-normal text-ink-subtle">· {job.companyName}</span>
                  </p>
                  <p className="mt-0.5 text-xs text-ink-tertiary">
                    {[
                      job.location,
                      job.remote && !/remote/i.test(job.location ?? "") ? "Remote" : null,
                      pay(job),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  <p className="mt-1.5 text-sm leading-6 text-ink-muted">{job.scoreReason}</p>
                </div>
                <div className="ml-auto shrink-0">
                  {(job.score ?? 0) >= threshold ? (
                    <Badge tone="success">Qualifies</Badge>
                  ) : (
                    <Badge tone="neutral">Below {threshold}</Badge>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </Card>
      ) : null}

      {total > 0 ? (
        <Card className="mt-4">
          <h2 className="mb-3 text-base font-medium text-ink">After your filters</h2>
          <ul className="divide-y divide-hairline" data-testid="filter-counts">
            {(Object.keys(FILTER_LABELS) as FilterResult[])
              .filter((key) => verdicts[key])
              .map((key) => (
                <li key={key} className="flex items-center justify-between py-2.5 text-sm">
                  <span className={key === "pass" ? "text-success" : "text-ink-muted"}>
                    {FILTER_LABELS[key]}
                  </span>
                  <span className="font-mono text-ink-subtle" data-filter={key}>
                    {verdicts[key]}
                  </span>
                </li>
              ))}
          </ul>
        </Card>
      ) : null}

      {companies.length > 0 ? (
        <details className="mt-4 rounded-xl border border-hairline bg-surface-1 p-6">
          <summary className="cursor-pointer text-base font-medium text-ink">
            Companies ({companies.length})
          </summary>
          <ul className="mt-3 divide-y divide-hairline">
            {companies.map((company) => (
              <li key={company.id} className="flex items-center justify-between py-2.5 text-sm">
                <span className="text-ink">
                  {company.name} <Badge tone="neutral">{company.platform}</Badge>
                </span>
                <span className="font-mono text-ink-subtle">{company.jobs}</span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </>
  );
}
