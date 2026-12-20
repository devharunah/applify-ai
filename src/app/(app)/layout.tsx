import { Nav } from "@/components/nav";
import { isBusy } from "@/lib/activity";
import { requireUser } from "@/lib/auth/current-user";
import { isAdmin } from "@/lib/auth/members";
import { getDb } from "@/lib/db";

export default async function AppLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // The proxy only saw a cookie. This proves it, and sends anyone else to sign in.
  const viewer = await requireUser();
  const db = await getDb();
  const [admin, busy] = await Promise.all([isAdmin(db, viewer.id), isBusy(db, viewer.id)]);

  return (
    <>
      <Nav admin={admin} busy={busy} />
      <main className="mx-auto max-w-5xl px-6 py-10">{children}</main>
    </>
  );
}
