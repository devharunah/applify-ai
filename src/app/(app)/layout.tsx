import { Nav } from "@/components/nav";

export default function AppLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <>
      <Nav />
      <main className="mx-auto max-w-5xl px-6 py-10">{children}</main>
    </>
  );
}
