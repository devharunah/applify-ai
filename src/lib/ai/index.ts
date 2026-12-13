import type { AiClient } from "./types";

export type { AiClient, StructuredRequest } from "./types";

/**
 * The OpenAI client, or `null` when no key is configured. Callers must handle `null` with a
 * clearly labelled non-AI fallback, so the app still runs on a laptop and in CI.
 */
export async function getAi(): Promise<AiClient | null> {
  const apiKey = process.env["OPENAI_API_KEY"];
  if (!apiKey) return null;

  const { createOpenAiClient } = await import("./openai");
  return createOpenAiClient(apiKey);
}
