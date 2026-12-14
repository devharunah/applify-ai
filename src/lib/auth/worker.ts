import { requireEnv } from "@/lib/env";

function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let index = 0; index < a.length; index++)
    difference |= a.charCodeAt(index) ^ b.charCodeAt(index);
  return difference === 0;
}

/**
 * Checks the worker's bearer token. Returns a response to send back when the call is refused,
 * or `null` when it may go ahead. With no WORKER_TOKEN set, the worker API is switched off.
 */
export function refuseWorker(request: Request): Response | null {
  let expected: string;
  try {
    expected = requireEnv("WORKER_TOKEN");
  } catch {
    return Response.json(
      { error: "The worker API is off: WORKER_TOKEN is not set." },
      { status: 503 },
    );
  }

  const given = request.headers.get("authorization") ?? "";
  if (!given.startsWith("Bearer ") || !sameText(given.slice(7), expected)) {
    return Response.json({ error: "Not allowed." }, { status: 401 });
  }
  return null;
}
