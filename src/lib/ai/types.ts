import type { z } from "zod";

export interface StructuredRequest<T> {
  /** `smart` for reading resumes and drafting; `fast` for scoring and sorting. */
  model: "smart" | "fast";
  /** Short name for the schema, letters and underscores only. */
  name: string;
  system: string;
  user: string;
  schema: z.ZodType<T>;
}

/** The only door to a language model. Tests pass a fake; production passes OpenAI. */
export interface AiClient {
  structured<T>(request: StructuredRequest<T>): Promise<T>;
}
