import { getAi } from "@/lib/ai";
import { type AssistantEvent, runAssistant } from "@/lib/assistant/agent";
import { type StoredStep, listMessages, saveMessage } from "@/lib/assistant/repo";
import { signInFirst, userFromRequest } from "@/lib/auth/current-user";
import { getDb } from "@/lib/db";
import { getFeedSetup } from "@/lib/jobs/feeds";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const MAX_MESSAGE = 2_000;

/**
 * One chat message in, a stream out: one JSON event per line (a step starting or finishing,
 * the reply, then done), so the page can show each step as it happens.
 */
export async function POST(request: Request) {
  const viewer = await userFromRequest(request);
  if (!viewer) return signInFirst();

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const message =
    typeof body["message"] === "string" ? body["message"].trim().slice(0, MAX_MESSAGE) : "";
  if (!message) return Response.json({ error: "Type a message first." }, { status: 400 });

  const [db, ai, setup] = await Promise.all([getDb(), getAi(), getFeedSetup()]);
  const history = (await listMessages(db, viewer.id, 12)).map(({ role, content }) => ({
    role,
    content,
  }));
  await saveMessage(db, viewer.id, { role: "user", content: message });

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const steps = new Map<string, StoredStep>();
      const emit = (event: AssistantEvent) => {
        if (event.type === "step") {
          steps.set(event.id, {
            label: event.label,
            status: event.status,
            ...(event.detail ? { detail: event.detail } : {}),
          });
        }
        controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      };
      try {
        const reply = await runAssistant(
          { db, userId: viewer.id, ai, ...setup },
          history,
          message,
          emit,
        );
        await saveMessage(db, viewer.id, {
          role: "assistant",
          content: reply,
          steps: [...steps.values()],
        });
      } catch (error) {
        console.error("Assistant failed", error instanceof Error ? error.message : error);
        const text = "Something went wrong on my side. Try again in a minute.";
        emit({ type: "text", text });
        emit({ type: "done" });
        await saveMessage(db, viewer.id, {
          role: "assistant",
          content: text,
          steps: [...steps.values()],
        });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" },
  });
}
