import type { AiClient, StructuredRequest } from "@/lib/ai";
import { toStrictJsonSchema } from "@/lib/ai/openai";
import { emptyProfile, profileSchema } from "@/lib/profile/schema";

import { readFileSync } from "node:fs";
import { extractDocxText } from "../extract";
import { RESUME_SYSTEM_PROMPT, parseResume } from "../parse";

describe("parseResume", () => {
  it("uses the rule-based parser when there is no AI client", async () => {
    const result = await parseResume("Jordan Avery\njordan.avery@example.com", null);

    expect(result.method).toBe("offline");
    expect(result.profile.email).toBe("jordan.avery@example.com");
  });

  it("asks the AI with the grounding rules and returns what it says", async () => {
    const requests: StructuredRequest<unknown>[] = [];
    const answer = { ...emptyProfile(), fullName: "Jordan Avery", skills: ["TypeScript"] };
    const ai: AiClient = {
      async structured<T>(request: StructuredRequest<T>) {
        requests.push(request as StructuredRequest<unknown>);
        return request.schema.parse(answer);
      },
    };

    const result = await parseResume("Jordan Avery\nSkills: TypeScript", ai);

    expect(result).toEqual({ method: "ai", profile: answer });
    expect(requests).toHaveLength(1);
    expect(requests[0]?.model).toBe("smart");
    expect(requests[0]?.system).toBe(RESUME_SYSTEM_PROMPT);
    expect(requests[0]?.system).toContain("Never add a skill");
    expect(requests[0]?.user).toContain("Skills: TypeScript");
  });

  it("cuts very long resumes before sending them", async () => {
    let sent = "";
    const ai: AiClient = {
      async structured<T>(request: StructuredRequest<T>) {
        sent = request.user;
        return request.schema.parse(emptyProfile());
      },
    };

    await parseResume("x".repeat(100_000), ai);

    expect(sent.length).toBeLessThan(31_000);
  });

  it("falls back to basic rules when the AI call fails, and says so", async () => {
    const ai: AiClient = {
      async structured() {
        throw new Error("404 The model `gpt-5` does not exist or you do not have access to it.");
      },
    };
    const error = jest.spyOn(console, "error").mockImplementation(() => {});

    const result = await parseResume("Jordan Avery\njordan.avery@example.com", ai);

    expect(result.method).toBe("ai_failed");
    expect(result.profile.fullName).toBe("Jordan Avery");
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });
});

describe("the profile schema as an OpenAI strict schema", () => {
  const collect = (node: unknown, found: Record<string, unknown>[] = []) => {
    if (node && typeof node === "object") {
      const record = node as Record<string, unknown>;
      if (record["type"] === "object") found.push(record);
      for (const value of Object.values(record)) collect(value, found);
    }
    return found;
  };

  it("marks every object closed with every property required", () => {
    const objects = collect(toStrictJsonSchema(profileSchema));

    expect(objects.length).toBeGreaterThanOrEqual(3);
    for (const object of objects) {
      expect(object["additionalProperties"]).toBe(false);
      expect(object["required"]).toEqual(Object.keys(object["properties"] as object));
    }
  });
});

describe("extractDocxText", () => {
  it("returns the same lines the sample resume was built from", () => {
    const text = extractDocxText(new Uint8Array(readFileSync("fixtures/sample-resume.docx")));
    const source = readFileSync("fixtures/sample-resume.txt", "utf8").replace(/\r\n/g, "\n").trim();

    expect(text).toBe(source);
  });
});
