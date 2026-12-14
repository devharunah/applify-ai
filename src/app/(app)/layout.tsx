import { Nav } from "@/components/nav";
import { requireUser } from "@/lib/auth/current-user";

export default async function AppLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // The proxy only saw a cookie. This proves it, and sends anyone else to sign in.
  await requireUser();

  return (
    <>
      <Nav />
      <main className="mx-auto max-w-5xl px-6 py-10">{children}</main>
    </>
  );
}
