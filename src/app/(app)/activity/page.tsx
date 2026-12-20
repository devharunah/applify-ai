import { ActivityFeed } from "@/components/activity-feed";
import { Card, PageHeader } from "@/components/ui";
import { listActivity } from "@/lib/activity";
import { requireUser } from "@/lib/auth/current-user";
import { getDb } from "@/lib/db";
import { dispatchConfigured } from "@/lib/github-dispatch";

export const dynamic = "force-dynamic";

export default async function ActivityPage() {
  const { id: userId } = await requireUser();
  const entries = await listActivity(await getDb(), userId);

  return (
    <>
      <PageHeader
        title="Activity"
        lead="What the app is doing for you, step by step: finding companies, reading their job boards, scoring, queueing and filling forms. It also runs by itself every hour."
      />
      <Card>
        <ActivityFeed initial={entries} workerStartable={dispatchConfigured()} />
      </Card>
    </>
  );
}
