// Runs the job search for everyone on the live app, one step per request, until it is done.
// Used by .github/workflows/apply.yml. The log of this public repository is public, so it
// prints only what the app answers, which names no person and no job.
const appUrl = process.env.APP_URL;
const token = process.env.WORKER_TOKEN;
if (!appUrl || !token) {
  console.error("APP_URL and WORKER_TOKEN must be set. See .env.example.");
  process.exit(1);
}

const MAX_CALLS = 20;
let request = { step: "discover", round: 0 };
for (let call = 0; call < MAX_CALLS && request.step; call += 1) {
  const response = await fetch(new URL("/api/worker/pipeline", appUrl), {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify(request),
    signal: AbortSignal.timeout(300_000),
  });
  if (!response.ok) {
    // One step failing should not stop forms being filled; the next run tries again.
    console.error(`Step ${request.step} answered ${response.status}; stopping the search here.`);
    break;
  }
  const body = await response.json();
  console.log(
    `${request.step}${request.round ? ` (round ${request.round + 1})` : ""}: ${body.message}`,
  );
  request = { step: body.next, round: body.round ?? 0, runId: body.runId };
}
