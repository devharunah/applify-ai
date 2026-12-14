import { Badge, Card, Notice, PageHeader, buttonClass } from "@/components/ui";
import { getDb } from "@/lib/db";
import { jobCountsByCompany } from "@/lib/jobs/repo";

export const dynamic = "force-dynamic";

export default async function JobsPage({
  searchParams,
}: {
  searchParams: Promise<{ refreshed?: string; failed?: string }>;
}) {
  const { refreshed, failed } = await searchParams;
  const companies = await jobCountsByCompany(await getDb());
  const total = companies.reduce((sum, company) => sum + company.jobs, 0);

  return (
    <>
      <PageHeader
        title="Jobs"
        lead="Open roles pulled from company career pages on Greenhouse, Lever and Ashby."
      />

      {refreshed ? <Notice tone="success">Refreshed: {refreshed} open jobs found.</Notice> : null}
      {failed ? (
        <Notice tone="warn">
          {failed} company board(s) could not be read this time. Their jobs were left as they were.
        </Notice>
      ) : null}

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <p className="text-sm text-ink-muted">
            <span className="text-2xl font-semibold text-ink" data-testid="job-total">
              {total}
            </span>{" "}
            open jobs across {companies.length} companies
          </p>
          <form action="/api/jobs/refresh" method="post">
            <button type="submit" className={buttonClass}>
              Refresh jobs
            </button>
          </form>
        </div>
      </Card>

      {companies.length > 0 ? (
        <Card className="mt-4">
          <h2 className="mb-3 text-base font-medium text-ink">Companies</h2>
          <ul className="divide-y divide-hairline">
            {companies.map((company) => (
              <li key={company.id} className="flex items-center justify-between py-2.5 text-sm">
                <span className="text-ink">
                  {company.name} <Badge tone="neutral">{company.platform}</Badge>
                </span>
                <span className="font-mono text-ink-subtle">{company.jobs}</span>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </>
  );
}
