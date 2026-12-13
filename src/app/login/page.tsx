export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center px-6">
      <h1 className="text-2xl font-semibold tracking-tight text-ink">Sign in</h1>
      <p className="mt-2 text-sm text-ink-subtle">Enter the password for this app.</p>
      <form action="/api/login" method="post" className="mt-6 grid gap-3">
        <label className="grid gap-1.5 text-sm text-ink-muted">
          Password
          <input
            type="password"
            name="password"
            required
            autoComplete="current-password"
            className="rounded-lg border border-hairline bg-surface-1 px-3 py-2 text-ink outline-none focus:border-primary"
          />
        </label>
        {error ? <p className="text-sm text-danger">That password is not right.</p> : null}
        <button
          type="submit"
          className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary-hover"
        >
          Sign in
        </button>
      </form>
    </main>
  );
}
