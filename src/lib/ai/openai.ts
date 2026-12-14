import OpenAI from "openai";
import { z } from "zod";

import type { AiClient, StructuredRequest } from "./types";

/**
 * Defaults; override with OPENAI_MODEL_SMART and OPENAI_MODEL_FAST. Checked against the
 * project key's model list on 14 December 2026: plain `gpt-5` and `gpt-5-mini` are not offered.
 */
export const DEFAULT_MODELS = { smart: "gpt-5.4", fast: "gpt-5.4-mini" } as const;

/** JSON Schema for OpenAI's strict structured outputs, built from the same zod schema we validate with. */
export function toStrictJsonSchema(schema: z.ZodType): Record<string, unknown> {
  const jsonSchema = { ...(z.toJSONSchema(schema) as Record<string, unknown>) };
  jsonSchema["$schema"] = undefined;
  return jsonSchema;
}

export function createOpenAiClient(apiKey: string): AiClient {
  // A stuck call must not hold an upload open for minutes; one retry covers a dropped connection.
  const client = new OpenAI({ apiKey, timeout: 60_000, maxRetries: 1 });
  const models = {
    smart: process.env["OPENAI_MODEL_SMART"] || DEFAULT_MODELS.smart,
    fast: process.env["OPENAI_MODEL_FAST"] || DEFAULT_MODELS.fast,
  };

  return {
    async structured<T>(request: StructuredRequest<T>): Promise<T> {
      const response = await client.responses.create({
        model: models[request.model],
        input: [
          { role: "system", content: request.system },
          { role: "user", content: request.user },
        ],
        text: {
          format: {
            type: "json_schema",
            name: request.name,
            strict: true,
            schema: toStrictJsonSchema(request.schema),
          },
        },
      });

      // Never trust the model's JSON: parse it with the same schema it was asked to follow.
      return request.schema.parse(JSON.parse(response.output_text));
    },
  };
}
