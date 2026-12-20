import { AssistantChat } from "@/components/assistant-chat";
import { ResumeUploader } from "@/components/resume-uploader";
import { SubmitButton } from "@/components/submit-button";
import { Card, PageHeader, secondaryButtonClass } from "@/components/ui";
import { listMessages } from "@/lib/assistant/repo";
import { requireUser } from "@/lib/auth/current-user";
import { getDb } from "@/lib/db";
import { getProfile } from "@/lib/profile/repo";

export const dynamic = "force-dynamic";

export default async function AssistantPage() {
  const { id: userId } = await requireUser();
  const db = await getDb();
  const [stored, messages] = await Promise.all([getProfile(db, userId), listMessages(db, userId)]);

  return (
    <>
      <PageHeader
        title="Assistant"
        lead="Tell it what you are looking for. It finds, scores and queues jobs, and shows each step as it works."
      />

      {stored ? null : (
        <Card className="mb-4">
          <p className="mb-3 text-sm text-ink">
            First, your resume. Everything else starts from it.
          </p>
          <ResumeUploader hasResume={false} />
        </Card>
      )}

      <Card>
        <AssistantChat initial={messages} />
      </Card>

      {messages.length > 0 ? (
        <form action="/api/assistant/clear" method="post" className="mt-3">
          <SubmitButton className={secondaryButtonClass} pendingLabel="Clearing…">
            Clear chat
          </SubmitButton>
        </form>
      ) : null}
    </>
  );
}
