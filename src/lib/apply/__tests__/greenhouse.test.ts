import { readFileSync } from "node:fs";

import { parseResumeOffline } from "@/lib/resume/offline";

import { greenhouseFormUrl, parseGreenhouseQuestions } from "../greenhouse";
import { planApplication } from "../plan";

const json = JSON.parse(readFileSync("fixtures/forms/greenhouse-questions.json", "utf8"));

describe("parseGreenhouseQuestions", () => {
  const fields = parseGreenhouseQuestions(json);

  it("reads every question, including the equal-opportunity ones", () => {
    expect(fields.map((field) => field.id)).toEqual([
      "first_name",
      "last_name",
      "email",
      "phone",
      "resume",
      "cover_letter",
      "question_101",
      "question_102",
      "question_103",
      "question_104",
      "question_105",
      "question_106",
      "question_107",
      "country",
      "candidate-location",
      "gender",
      "veteran_status",
    ]);
  });

  it("takes the file input for the resume and keeps options for dropdowns", () => {
    expect(fields.find((field) => field.id === "resume")).toEqual({
      id: "resume",
      label: "Resume/CV",
      type: "file",
      required: true,
    });
    expect(fields.find((field) => field.id === "question_102")).toMatchObject({
      type: "select",
      required: true,
      options: ["Yes", "No"],
    });
    expect(fields.find((field) => field.id === "veteran_status")?.label).toBe("Veteran status");
  });

  it("builds the hosted form address", () => {
    expect(greenhouseFormUrl("example-gh", "1001")).toBe(
      "https://job-boards.greenhouse.io/embed/job_app?for=example-gh&token=1001",
    );
  });

  it("plans the whole practice form with nothing guessed", async () => {
    const profile = parseResumeOffline(
      readFileSync("fixtures/sample-resume.txt", "utf8"),
      new Date("2026-12-14"),
    );
    const plan = await planApplication(
      fields,
      {
        profile,
        answers: {
          work_countries: "Kenya",
          needs_sponsorship: "no",
          notice_period: "One month",
          consent_privacy_notices: "yes",
        },
        job: {
          title: "Senior Backend Engineer",
          companyName: "Example Greenhouse Co",
          location: "Remote - Kenya",
          description: "",
        },
      },
      null,
    );

    expect(plan.status).toBe("ready");
    const values = Object.fromEntries(plan.fields.map((field) => [field.id, field.value]));
    expect(values).toMatchObject({
      first_name: "Jordan",
      country: "Kenya",
      "candidate-location": "Nairobi, Kenya",
      resume: "resume",
      cover_letter: null,
      question_102: "No",
      question_103: "Yes",
      question_104: "Kenya",
      question_105: "One month",
      question_106: null,
      question_107: "I agree",
      gender: "Decline To Self Identify",
      veteran_status: "I don't wish to answer",
    });
  });
});
