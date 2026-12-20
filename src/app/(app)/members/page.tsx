import { SubmitButton } from "@/components/submit-button";
import { headers } from "next/headers";
import { notFound } from "next/navigation";

import { CopyText } from "@/components/copy-text";
import { Badge, Card, Notice, PageHeader, buttonClass, inputClass } from "@/components/ui";
import { requireUser } from "@/lib/auth/current-user";
import { isAdmin, listInvites, listMembers } from "@/lib/auth/members";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function MembersPage({
  searchParams,
}: { searchParams: Promise<{ invited?: string; error?: string }> }) {
  const { invited, error } = await searchParams;
  const viewer = await requireUser();
  const db = await getDb();
  // Members do not learn this page exists.
  if (!(await isAdmin(db, viewer.id))) notFound();

  const [members, pending, head] = await Promise.all([listMembers(db), listInvites(db), headers()]);
  const host = head.get("host") ?? "localhost:3000";
  const protocol =
    head.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  const signupLink = `${protocol}://${host}/signup`;

  return (
    <>
      <PageHeader
        title="Members"
        lead="Invite the people who may use this app. Each person sees only their own resume, jobs and applications."
      />

      {invited ? (
        <Notice tone="success">
          Invited. Send them the sign-up link below: the app cannot email them yet.
        </Notice>
      ) : null}
      {error ? <Notice tone="danger">{error}</Notice> : null}

      <Card>
        <h2 className="mb-3 text-base font-medium text-ink">Invite someone</h2>
        <form action="/api/members/invite" method="post" className="flex flex-wrap items-end gap-3">
          <label className="text-sm text-ink-muted">
            <span className="mb-1.5 block">Their email</span>
            <input
              name="email"
              type="email"
              required
              autoComplete="off"
              placeholder="name@example.com"
              className={`${inputClass} w-72`}
            />
          </label>
          <SubmitButton className={buttonClass} pendingLabel="Inviting…">
            Invite
          </SubmitButton>
        </form>
        <p className="mt-5 mb-2 text-sm text-ink-muted">
          Then send them this link. They sign up with the email you invited.
        </p>
        <CopyText text={signupLink} label="Copy link" />
      </Card>

      <Card className="mt-4">
        <h2 className="mb-3 text-base font-medium text-ink">Waiting to sign up</h2>
        {pending.length === 0 ? (
          <p className="text-sm text-ink-tertiary">Nobody.</p>
        ) : (
          <ul className="divide-y divide-hairline" data-testid="invites">
            {pending.map((invite) => (
              <li key={invite.id} className="flex items-center justify-between gap-4 py-3 text-sm">
                <span className="text-ink">{invite.email}</span>
                <form action="/api/members/remove" method="post">
                  <input type="hidden" name="id" value={invite.id} />
                  <SubmitButton
                    className="inline-flex items-center text-xs text-ink-subtle hover:text-danger"
                    pendingLabel="Withdrawing…"
                  >
                    Withdraw
                  </SubmitButton>
                </form>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="mt-4">
        <h2 className="mb-3 text-base font-medium text-ink">Members</h2>
        <ul className="divide-y divide-hairline" data-testid="members">
          {members.map((member) => (
            <li key={member.id} className="flex items-center justify-between gap-4 py-3 text-sm">
              <span>
                <span className="text-ink">{member.name}</span>{" "}
                <span className="text-ink-subtle">· {member.email}</span>
              </span>
              <Badge tone={member.role === "admin" ? "success" : "neutral"}>
                {member.role === "admin" ? "Admin" : "Member"}
              </Badge>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
