import { z } from "zod";

import type { AiClient } from "@/lib/ai";

import {
  TOOL_LABELS,
  TOOL_NAMES,
  type ToolArgs,
  type ToolContext,
  type ToolName,
  WORK_MODES,
  runTool,
} from "./tools";

/** At most this many tool calls for one message, so a confused model cannot loop for ever. */
export const MAX_TOOL_CALLS = 8;

export type AssistantEvent =
  | {
      type: "step";
      id: string;
      tool: ToolName;
      label: string;
      status: "started" | "done" | "failed";
      detail?: string;
    }
  | { type: "text"; text: string }
  | { type: "done" };

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

/**
 * Each round the model either calls one tool or replies. Every field is always present (strict
 * structured outputs need that); a field a tool does not use is null.
 */
export const decisionSchema = z.object({
  action: z.enum([...TOOL_NAMES, "reply"]),
  reply: z.string(),
  roles: z.array(z.string()).nullable(),
  workMode: z.enum(WORK_MODES).nullable(),
  workCountries: z.array(z.string()).nullable(),
  minScore: z.number().int().nullable(),
  jobNumber: z.number().int().nullable(),
  limit: z.number().int().nullable(),
});
export type Decision = z.infer<typeof decisionSchema>;

export const ASSISTANT_SYSTEM_PROMPT = `You are the assistant inside Applify AI, which finds jobs on company career pages (Greenhouse, Lever, Ashby) that fit a person's resume and fills in the applications.

Each round, either call ONE tool (set "action" to its name and fill only its fields, others null) or answer (action "reply", with the answer in "reply"). Call get_status first when you do not know where things stand. After a tool, you see its result and decide again.

Tools:
- get_status: resume, search settings, how many jobs pass, applications by status.
- update_search: change roles (job titles), workMode (${WORK_MODES.join(", ")}), workCountries (countries the person can legally work in) or minScore (40 to 95). Only what the person asked to change.
- find_jobs: look for new companies, read job boards, filter, score and queue. Takes a minute or two.
- list_top_jobs: the best scored matches (limit 1 to 10), numbered.
- explain_job: one job from that list by jobNumber.
- queue_jobs: queue every match at or above the person's lowest score.
- start_applying: start filling queued forms now.

Rules:
- Only use tool results for facts. Never invent jobs, scores, companies or numbers.
- Never claim a skill, qualification or years of experience the resume does not show.
- You cannot turn on sending applications to employers: tell them it is in Settings. You cannot answer a parked job's questions: point them to Questions. You cannot change the resume or profile.
- Countries only, never an address. Never ask for passwords, ID numbers or bank details.
- Replies are short and plain: a few sentences or a short list. Name jobs as "title at company (score)".`;

const argsOf = (decision: Decision): ToolArgs => ({
  roles: decision.roles,
  workMode: decision.workMode,
  workCountries: decision.workCountries,
  minScore: decision.minScore,
  jobNumber: decision.jobNumber,
  limit: decision.limit,
});

/** Without an AI key, a few plain phrases still work. */
export function offlinePlan(message: string): ToolName[] {
  const text = message.toLowerCase();
  if (/\b(find|search|look|new jobs|refresh)\b/.test(text)) return ["find_jobs", "list_top_jobs"];
  if (/\b(apply|queue|send)\b/.test(text)) return ["queue_jobs", "start_applying"];
  if (/\b(best|top|matches|list|show)\b/.test(text)) return ["list_top_jobs"];
  return ["get_status"];
}

function offlineReply(results: { tool: ToolName; summary: string; data?: unknown }[]): string {
  const lines = results.map((result) => result.summary);
  const listed = results.find((result) => result.tool === "list_top_jobs")?.data as
    | { jobs: { number: number; title: string; company: string; score: number | null }[] }
    | undefined;
  for (const job of listed?.jobs ?? [])
    lines.push(`${job.number}. ${job.title} at ${job.company} (${job.score})`);
  lines.push(
    'No AI key is set, so I understand only a few phrases: "find jobs", "show my best matches", "apply", "status".',
  );
  return lines.join("\n");
}

/** Shortens a tool result before it goes back to the model. */
const forModel = (value: unknown) => JSON.stringify(value ?? null).slice(0, 6_000);

/**
 * Answers one message, calling tools as needed and reporting each one as a step.
 * Returns the final reply, which the caller stores with the chat.
 */
export async function runAssistant(
  ctx: Omit<ToolContext, "progress">,
  history: ChatTurn[],
  message: string,
  emit: (event: AssistantEvent) => void,
): Promise<string> {
  let stepNumber = 0;
  const call = async (tool: ToolName, args: ToolArgs) => {
    stepNumber += 1;
    const id = `s${stepNumber}`;
    const label = TOOL_LABELS[tool];
    emit({ type: "step", id, tool, label, status: "started" });
    try {
      const result = await runTool(tool, args, {
        ...ctx,
        progress: (detail) => emit({ type: "step", id, tool, label, status: "started", detail }),
      });
      emit({ type: "step", id, tool, label, status: "done", detail: result.summary });
      return { tool, ...result };
    } catch (error) {
      console.error(
        `Assistant tool ${tool} failed`,
        error instanceof Error ? error.message : error,
      );
      const summary = "That step failed. Try again in a minute.";
      emit({ type: "step", id, tool, label, status: "failed", detail: summary });
      return { tool, summary };
    }
  };

  let reply: string;
  if (!ctx.ai) {
    const results = [];
    for (const tool of offlinePlan(message)) results.push(await call(tool, {}));
    reply = offlineReply(results);
  } else {
    const transcript = history.slice(-12).map((turn) => `${turn.role}: ${turn.content}`);
    transcript.push(`user: ${message}`);
    reply = "";
    for (let round = 0; round <= MAX_TOOL_CALLS; round += 1) {
      const lastRound = round === MAX_TOOL_CALLS;
      const ask = () =>
        (ctx.ai as AiClient).structured({
          model: "smart",
          name: "assistant_decision",
          system: ASSISTANT_SYSTEM_PROMPT,
          user: `${transcript.join("\n\n")}${lastRound ? "\n\nNo more tools: reply now with what you have." : ""}`,
          schema: decisionSchema,
        });
      // One unreadable answer gets one more try; a second ends the message with what was done.
      const decision = await ask()
        .catch(() => ask())
        .catch((error: unknown) => {
          console.error(
            "Assistant decision failed",
            error instanceof Error ? error.message : error,
          );
          return null;
        });
      if (!decision) {
        reply =
          stepNumber > 0
            ? "I did the steps above, then lost my train of thought. Ask again to carry on."
            : "I could not work that out. Try asking another way.";
        break;
      }
      if (decision.action === "reply" || lastRound) {
        reply = decision.reply.trim() || "Done.";
        break;
      }
      const result = await call(decision.action, argsOf(decision));
      transcript.push(
        `tool ${decision.action} result: ${result.summary}\n${forModel(result.data)}`,
      );
    }
  }

  emit({ type: "text", text: reply });
  emit({ type: "done" });
  return reply;
}
