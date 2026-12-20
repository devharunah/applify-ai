/**
 * Starts the hosted worker (`.github/workflows/apply.yml`) at once, instead of at the next half
 * hour. Needs GITHUB_DISPATCH_TOKEN: a fine-grained token limited to this repository with
 * "Actions: read and write". Without it the worker still runs on its schedule.
 */
export function dispatchConfigured(): boolean {
  return Boolean(process.env["GITHUB_DISPATCH_TOKEN"] && process.env["GITHUB_REPOSITORY"]);
}

export async function startHostedWorker(fetcher: typeof fetch = fetch): Promise<boolean> {
  const token = process.env["GITHUB_DISPATCH_TOKEN"];
  const repository = process.env["GITHUB_REPOSITORY"];
  if (!token || !repository || !/^[\w.-]+\/[\w.-]+$/.test(repository)) return false;

  const response = await fetcher(
    `https://api.github.com/repos/${repository}/actions/workflows/apply.yml/dispatches`,
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        accept: "application/vnd.github+json",
        "user-agent": "applify-ai",
        "content-type": "application/json",
      },
      // The app has just run discovery, refresh and scoring itself, so the job skips them.
      body: JSON.stringify({ ref: "main", inputs: { skip_pipeline: "true" } }),
    },
  );
  if (!response.ok) console.error("Starting the worker failed", response.status);
  return response.ok;
}
