import { readFileSync } from "node:fs";

import type { AiClient, StructuredRequest } from "@/lib/ai";
import { parseResumeOffline } from "@/lib/resume/offline";

import { laterAnswerKey } from "../normalize";
import { planApplication } from "../plan";
import type { FormField, PlanContext } from "../types";

const profile = parseResumeOffline(
  readFileSync("fixtures/sample-resume.txt", "utf8"),
  new Date("2026-12-14"),
);

const context = (
  answers: Record<string, string> = {},
  location: string | null = "Nairobi, Kenya",
): PlanContext => ({
  profile,
  answers: {
    work_countries: "Kenya, Uganda",
    needs_sponsorship: "no",
    willing_to_relocate: "no",
    notice_period: "One month",
    expected_salary_answer: "Negotiable, based on the full package",
    over_18: "yes",
    consent_privacy_notices: "yes",
    previous_employers_applied: "Brightpath Labs",
    ...answers,
  },
  job: {
    title: "Senior Backend Engineer",
    companyName: "Fernhill",
    location,
    description: "Node.js and PostgreSQL.",
  },
});

const field = (label: string, overrides: Partial<FormField> = {}): FormField => ({
  id: label.toLowerCase().replace(/\W+/g, "_"),
  label,
  type: "text",
  required: true,
  ...overrides,
});

const yesNo = { type: "select" as const, options: ["Yes", "No"] };

const plan = (fields: FormField[], ctx = context(), ai: AiClient | null = null) =>
  planApplication(fields, ctx, ai);

async function one(f: FormField, ctx = context()) {
  const result = await plan([f], ctx);
  return { ...result.fields[0], status: result.status, parkReason: result.parkReason };
}

describe("known fields", () => {
  it("fills identity from the resume", async () => {
    const result = await plan([
      field("First Name"),
      field("Last Name"),
      field("Email"),
      field("Phone"),
      field("Resume/CV", { type: "file" }),
    ]);

    expect(result.status).toBe("ready");
    expect(result.fields.map((f) => f.value)).toEqual([
      "Jordan",
      "Avery",
      profile.email,
      profile.phone,
      "resume",
    ]);
    expect(result.fields.every((f) => f.classification === "known")).toBe(true);
  });

  it("answers sponsorship and relocation from the questionnaire, using the form's own options", async () => {
    expect(
      await one(field("Will you now or in the future require visa sponsorship?", yesNo)),
    ).toMatchObject({ value: "No", source: "answers" });
    expect(
      await one(field("Are you open to relocation?", { type: "select", options: ["No", "Yes"] })),
    ).toMatchObject({ value: "No" });
  });

  it("answers sponsorship even when the wording mentions visa status", async () => {
    const label = "Will you now or in the future require sponsorship for employment visa status?";

    expect(await one(field(label, yesNo))).toMatchObject({
      value: "No",
      classification: "known",
      status: "ready",
    });
    // Picking "No" needs the form to offer it: a list of visa types alone parks instead.
    expect(
      await one(field(label, { type: "select", options: ["Yes, H-1B", "Yes, other"] })),
    ).toMatchObject({ status: "parked" });
  });

  it("answers the right to work from the job's country", async () => {
    const question = field(
      "Are you legally authorized to work in the country in which this job is located?",
      yesNo,
    );

    expect(await one(question)).toMatchObject({ value: "Yes", classification: "known" });
    expect(await one(question, context({}, "Toronto, Canada"))).toMatchObject({ value: "No" });
  });

  it("answers the right to work from a country named in the question", async () => {
    expect(
      await one(field("Are you authorized to work in the United States?", yesNo)),
    ).toMatchObject({ value: "No" });
    expect(await one(field("Do you have the right to work in Kenya?", yesNo))).toMatchObject({
      value: "Yes",
    });
  });

  it("parks a right-to-work question when it cannot tell which country is meant", async () => {
    const result = await one(
      field("Are you authorized to work in this location?", yesNo),
      context({}, "Remote"),
    );

    expect(result).toMatchObject({ status: "parked", classification: "risky", value: null });
  });

  it("says whether the person has worked for this company before", async () => {
    const question = field("Have you ever been employed by Fernhill before?", yesNo);

    expect(await one(question)).toMatchObject({ value: "No" });
    expect(await one(question, context({ previous_employers_applied: "Fernhill" }))).toMatchObject({
      value: "Yes",
    });
  });

  it("uses the saved wording for salary and start date", async () => {
    expect(await one(field("What are your salary expectations?"))).toMatchObject({
      value: "Negotiable, based on the full package",
    });
    expect(await one(field("When can you start?"))).toMatchObject({ value: "One month" });
  });

  it("ticks a privacy notice only with consent, and parks without it", async () => {
    const box = field("I have read and agree to the Candidate Privacy Notice", {
      type: "checkbox",
    });

    expect(await one(box)).toMatchObject({ value: "true", status: "ready" });
    expect(await one(box, context({ consent_privacy_notices: "no" }))).toMatchObject({
      status: "parked",
      parkReason: "consent_not_given",
    });
  });

  it("parks when the form's choices do not include the true answer", async () => {
    const result = await one(
      field("Do you require sponsorship?", {
        type: "select",
        options: ["I am a US citizen", "I hold a green card"],
      }),
    );

    expect(result).toMatchObject({
      status: "parked",
      parkReason: "no_matching_option",
      value: null,
    });
  });
});

describe("demographic fields", () => {
  const gender = field("Gender", {
    type: "select",
    required: false,
    options: ["Male", "Female", "Non-binary", "Decline to self-identify"],
  });

  it("declines by default, in the form's own words", async () => {
    expect(await one(gender)).toMatchObject({
      classification: "demographic",
      value: "Decline to self-identify",
      source: "default",
    });
    expect(
      await one(
        field("Veteran status", {
          type: "select",
          options: ["I am a veteran", "I am not a veteran", "I don't wish to answer"],
        }),
      ),
    ).toMatchObject({
      value: "I don't wish to answer",
    });
  });

  it("uses the person's own answer only when they gave one", async () => {
    expect(await one(gender, context({ gender: "Female" }))).toMatchObject({
      value: "Female",
      source: "answers",
    });
  });

  it("leaves an optional one empty when there is no way to decline", async () => {
    const result = await one(
      field("Race / Ethnicity", {
        type: "select",
        required: false,
        options: ["Asian", "Black", "White"],
      }),
    );

    expect(result).toMatchObject({ value: null, status: "ready" });
  });

  it("parks a required one with no way to decline, rather than pick", async () => {
    const result = await one(
      field("Disability status", { type: "select", options: ["Yes", "No"] }),
    );

    expect(result).toMatchObject({
      value: null,
      status: "parked",
      parkReason: "no_matching_option",
    });
  });
});

describe("risky fields", () => {
  it.each([
    "Do you hold an active security clearance?",
    "Have you ever been convicted of a felony?",
    "How many years of experience do you have with Kubernetes?",
    "Do you have 5+ years of experience in people management?",
    "What is your current salary?",
    "Are you a US citizen?",
    "What type of visa do you hold?",
    "Are you subject to a non-compete agreement?",
    "Do you have a relative who works here?",
    "Do you hold a valid nursing license?",
    "What was your GPA?",
  ])("parks: %s", async (label) => {
    const result = await one(field(label));

    expect(result).toMatchObject({
      classification: "risky",
      value: null,
      status: "parked",
      parkReason: "risky_question",
    });
  });

  it("never sends a risky question to the AI", async () => {
    let called = false;
    const ai: AiClient = {
      async structured<T>(request: StructuredRequest<T>) {
        called = true;
        return request.schema.parse({ answers: [] });
      },
    };

    const result = await plan(
      [field("Do you hold an active security clearance?"), field("Why us?")],
      context(),
      ai,
    );

    expect(result.status).toBe("parked");
    expect(result.parkQuestion).toBe("Do you hold an active security clearance?");
    expect(called).toBe(false);
  });

  it("leaves an optional risky question empty and carries on", async () => {
    const result = await plan([
      field("First Name"),
      field("What is your current salary?", { required: false }),
    ]);

    expect(result.status).toBe("ready");
    expect(result.fields[1]).toMatchObject({ classification: "risky", value: null });
  });

  it("parks an unknown multiple-choice question instead of picking", async () => {
    const result = await one(
      field("Which shift pattern can you commit to?", {
        type: "select",
        options: ["Days", "Nights"],
      }),
    );

    expect(result).toMatchObject({
      classification: "risky",
      status: "parked",
      parkReason: "risky_question",
    });
  });

  it("uses an answer the person gave later to that exact question", async () => {
    const label = "Do you hold an active security clearance?";
    const result = await one(field(label, yesNo), context({ [laterAnswerKey(label)]: "No" }));

    expect(result).toMatchObject({ value: "No", source: "answers", status: "ready" });
  });
});

describe("answers given later", () => {
  const rightToWork =
    "Are you legally authorized to work in the country in which this job is located?";

  it("keeps an answer about one job to that job", async () => {
    const answers = { [laterAnswerKey(rightToWork, "job-a")]: "Yes" };
    const forJob = (id: string) => ({
      ...context(answers, "Remote"),
      job: { ...context().job, id, location: "Remote" },
    });

    expect(await one(field(rightToWork, yesNo), forJob("job-a"))).toMatchObject({
      value: "Yes",
      status: "ready",
    });
    expect(await one(field(rightToWork, yesNo), forJob("job-b"))).toMatchObject({
      value: null,
      status: "parked",
    });
  });

  it.each([
    "Are you legally authorized to work in the country for which you are applying?",
    "Are you authorized to work in the country in which this job is located?",
    "Are you located near this office?",
  ])("treats as about one job: %s", (label) => {
    expect(laterAnswerKey(label, "job-a")).not.toBe(laterAnswerKey(label, "job-b"));
  });

  it("shares an answer that does not depend on the job", () => {
    const label = "Do you hold an active security clearance?";
    expect(laterAnswerKey(label, "job-a")).toBe(laterAnswerKey(label, "job-b"));
  });

  it("never overrides an answer the rules already know", async () => {
    const label = "Will you now or in the future require visa sponsorship?";
    const result = await one(field(label, yesNo), context({ [laterAnswerKey(label)]: "Yes" }));

    expect(result).toMatchObject({ value: "No", source: "answers" });
  });
});

describe("draftable fields", () => {
  const why = field("Why do you want to work at Fernhill?", { type: "textarea" });

  const aiReturning = (answers: { id: string; canAnswer: boolean; answer: string }[]) => {
    const seen: { user?: string } = {};
    const ai: AiClient = {
      async structured<T>(request: StructuredRequest<T>) {
        seen.user = request.user;
        return request.schema.parse({ answers });
      },
    };
    return { ai, seen };
  };

  it("drafts open questions with AI, without sending contact details", async () => {
    const { ai, seen } = aiReturning([
      { id: why.id, canAnswer: true, answer: " I have built payment services in Node.js. " },
    ]);

    const result = await plan([field("Email"), why], context(), ai);

    expect(result.status).toBe("ready");
    expect(result.fields[1]).toMatchObject({
      classification: "draftable",
      value: "I have built payment services in Node.js.",
      source: "ai",
    });
    expect(seen.user).toContain("Why do you want to work at Fernhill?");
    expect(seen.user).not.toContain(profile.email);
    expect(seen.user).not.toContain(profile.phone);
  });

  it("parks when the AI says the profile cannot answer the question", async () => {
    const { ai } = aiReturning([{ id: why.id, canAnswer: false, answer: "" }]);

    const result = await plan([why], context(), ai);

    expect(result).toMatchObject({
      status: "parked",
      parkReason: "risky_question",
      parkQuestion: why.label,
    });
    expect(result.fields[0]?.value).toBeNull();
  });

  it("parks when the AI skips a question", async () => {
    const { ai } = aiReturning([]);

    expect((await plan([why], context(), ai)).status).toBe("parked");
  });

  it("parks with a clear reason when there is no AI key", async () => {
    expect(await plan([why])).toMatchObject({ status: "parked", parkReason: "needs_ai" });
  });

  it("does not draft optional open questions", async () => {
    const { ai, seen } = aiReturning([]);

    const result = await plan([{ ...why, required: false }], context(), ai);

    expect(result.status).toBe("ready");
    expect(seen.user).toBeUndefined();
  });
});
