import type { AiClient, StructuredRequest } from "@/lib/ai";
import { type Profile, emptyProfile } from "@/lib/profile/schema";

import { type RefinementOutput, applyRefinement, refineProfile, skillIsSupported } from "../refine";

const RESUME = `Jordan Avery
Senior Software Engineer. Skills: ReactJS, node, postgres, TypeScript, Go, AWS.
Acme Ltd, 2019 - Present: cut page load time by 40% and led a team of 4.`;

function raw(): Profile {
  return {
    ...emptyProfile(),
    fullName: "Jordan Avery",
    headline: "senior software engineer",
    summary: "Engineer.",
    skills: ["ReactJS", "node", "postgres", "TypeScript", "Go", "AWS"],
    roles: [
      {
        title: "Senior Software Engineer",
        employer: "Acme Ltd",
        startDate: "2019",
        endDate: "Present",
        highlights: ["cut page load time by 40%", "led a team of 4"],
      },
    ],
  };
}

function output(overrides: Partial<RefinementOutput> = {}): RefinementOutput {
  return {
    headline: "Senior Software Engineer · React, Node.js",
    summary: "Senior software engineer building web products.",
    skillGroups: [
      { group: "Languages", skills: ["TypeScript", "Go", "Python"] },
      { group: "Frameworks and libraries", skills: ["React", "Node.js", "React.js"] },
      { group: "Data", skills: ["PostgreSQL"] },
      { group: "Cloud and DevOps", skills: ["AWS", "Kubernetes"] },
    ],
    roleHighlights: [["Cut page load time by 40%.", "Led a team of 4 engineers."]],
    suggestedRoles: [
      { title: "Full Stack Engineer", reason: "React and Node.js across five years." },
      { title: "Frontend Engineer", reason: "Most work is in React." },
    ],
    ...overrides,
  };
}

describe("which skills the resume supports", () => {
  it("accepts standard names for skills it lists, and refuses new ones", () => {
    const listed = raw().skills;
    expect(skillIsSupported("React", listed, RESUME)).toBe(true);
    expect(skillIsSupported("Node.js", listed, RESUME)).toBe(true);
    expect(skillIsSupported("Go", listed, RESUME)).toBe(true);
    expect(skillIsSupported("Python", listed, RESUME)).toBe(false);
    expect(skillIsSupported("Kubernetes", listed, RESUME)).toBe(false);
    expect(skillIsSupported("R", listed, RESUME)).toBe(false);
  });

  it("does not take PostgreSQL from the word postgres unless it was read as a skill", () => {
    expect(skillIsSupported("PostgreSQL", ["postgres"], RESUME)).toBe(true);
    expect(skillIsSupported("PostgreSQL", [], "Worked with MySQL.")).toBe(false);
  });
});

describe("applying the tidy-up", () => {
  it("drops invented skills, merges duplicates and counts what it dropped", () => {
    const { profile, refinement } = applyRefinement(raw(), RESUME, output());

    expect(profile.skills).toEqual(["TypeScript", "Go", "React", "Node.js", "PostgreSQL", "AWS"]);
    expect(refinement.droppedSkills).toBe(2);
    expect(refinement.skillGroups.map((entry) => entry.group)).toEqual([
      "Languages",
      "Frameworks and libraries",
      "Data",
      "Cloud and DevOps",
    ]);
    expect(refinement.suggestedRoles.map((role) => role.title)).toEqual([
      "Full Stack Engineer",
      "Frontend Engineer",
    ]);
  });

  it("never changes the name, employer or dates, and keeps highlights whose numbers hold", () => {
    const { profile } = applyRefinement(raw(), RESUME, output());

    expect(profile.fullName).toBe("Jordan Avery");
    expect(profile.roles[0]).toMatchObject({
      employer: "Acme Ltd",
      startDate: "2019",
      endDate: "Present",
    });
    expect(profile.roles[0]?.highlights).toEqual([
      "Cut page load time by 40%.",
      "Led a team of 4 engineers.",
    ]);
  });

  it("keeps the original text when the new one brings a number the resume does not have", () => {
    const { profile } = applyRefinement(
      raw(),
      RESUME,
      output({
        summary: "Engineer with 10 years of experience.",
        roleHighlights: [["Cut page load time by 60%."]],
      }),
    );

    expect(profile.summary).toBe("Engineer.");
    expect(profile.roles[0]?.highlights).toEqual(["cut page load time by 40%", "led a team of 4"]);
  });

  it("hides a role reason that brings a number the resume does not have", () => {
    const { refinement } = applyRefinement(
      raw(),
      RESUME,
      output({ suggestedRoles: [{ title: "Tech Lead", reason: "Led a team of 12." }] }),
    );
    expect(refinement.suggestedRoles).toEqual([{ title: "Tech Lead", reason: "" }]);
  });

  it("never loses a listed skill: one the tidy-up left out goes under Other", () => {
    const { profile, refinement } = applyRefinement(
      raw(),
      RESUME,
      output({
        skillGroups: [{ group: "Frameworks and libraries", skills: ["React", "PostgreSQL"] }],
      }),
    );
    expect(profile.skills).toEqual(["React", "PostgreSQL", "node", "TypeScript", "Go", "AWS"]);
    expect(refinement.skillGroups.at(-1)).toEqual({
      group: "Other",
      skills: ["node", "TypeScript", "Go", "AWS"],
    });
  });

  it("keeps the original skills if every suggested one was refused", () => {
    const { profile } = applyRefinement(
      raw(),
      RESUME,
      output({ skillGroups: [{ group: "Languages", skills: ["Rust"] }] }),
    );
    expect(profile.skills).toEqual(raw().skills.map((skill) => skill));
  });
});

describe("refineProfile", () => {
  it("does nothing without AI", async () => {
    expect(await refineProfile(raw(), RESUME, null)).toBeNull();
  });

  it("does nothing when the AI call fails, so the upload still goes through", async () => {
    const ai: AiClient = {
      async structured() {
        throw new Error("timed out");
      },
    };
    const error = jest.spyOn(console, "error").mockImplementation(() => {});
    expect(await refineProfile(raw(), RESUME, ai)).toBeNull();
    error.mockRestore();
  });

  it("never sends the email or phone", async () => {
    let sent = "";
    const ai: AiClient = {
      async structured<T>(request: StructuredRequest<T>) {
        sent = request.user;
        return request.schema.parse(output());
      },
    };
    await refineProfile(
      { ...raw(), email: "jordan.avery@example.com", phone: "+1 555 0100" },
      "x",
      ai,
    );
    expect(sent).not.toContain("jordan.avery@example.com");
    expect(sent).not.toContain("555 0100");
  });
});
