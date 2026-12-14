import type { NextJob, PagePlan } from "@/lib/apply/queue";
import type { FormField } from "@/lib/apply/types";

export interface WorkerApi {
  next(): Promise<NextJob>;
  /** The resume of the person who owns this application. */
  resume(applicationId: string): Promise<Uint8Array>;
  /** For sites with no published question list: send what was read off the page, get the plan. */
  plan(applicationId: string, fields: FormField[]): Promise<Exclude<PagePlan, { kind: "refused" }>>;
  report(result: {
    applicationId: string;
    outcome: "filled" | "submitted" | "parked" | "failed";
    parkReason?: string;
    detail?: string;
    screenshot?: Uint8Array;
  }): Promise<void>;
}

/** Talks to the web app. The worker never opens the database or the file store itself. */
export function createWorkerApi(baseUrl: string, token: string): WorkerApi {
  const headers = { authorization: `Bearer ${token}` };

  async function call(path: string, init: RequestInit = {}): Promise<Response> {
    const response = await fetch(new URL(path, baseUrl), { ...init, headers });
    if (!response.ok) throw new Error(`${path} answered ${response.status}`);
    return response;
  }

  return {
    async next() {
      return (await (await call("/api/worker/next", { method: "POST" })).json()) as NextJob;
    },
    async resume(applicationId) {
      const path = `/api/worker/resume?application=${encodeURIComponent(applicationId)}`;
      return new Uint8Array(await (await call(path)).arrayBuffer());
    },
    async plan(applicationId, fields) {
      const response = await fetch(new URL("/api/worker/plan", baseUrl), {
        method: "POST",
        headers: { ...headers, "content-type": "application/json" },
        body: JSON.stringify({ applicationId, fields }),
      });
      if (!response.ok) throw new Error(`/api/worker/plan answered ${response.status}`);
      return (await response.json()) as Exclude<PagePlan, { kind: "refused" }>;
    },
    async report(result) {
      const form = new FormData();
      form.set("applicationId", result.applicationId);
      form.set("outcome", result.outcome);
      if (result.parkReason) form.set("parkReason", result.parkReason);
      if (result.detail) form.set("detail", result.detail);
      if (result.screenshot)
        form.set(
          "screenshot",
          new Blob([result.screenshot as BlobPart], { type: "image/png" }),
          "form.png",
        );
      await call("/api/worker/result", { method: "POST", body: form });
    },
  };
}
