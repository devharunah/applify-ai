import { profileFromForm } from "../form";

function form(entries: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(entries)) data.set(key, value);
  return data;
}

describe("profileFromForm", () => {
  it("reads the simple fields and trims them", () => {
    const profile = profileFromForm(
      form({
        fullName: "  Jordan Avery ",
        email: "jordan.avery@example.com",
        seniority: "senior",
        yearsOfExperience: "9",
      }),
    );

    expect(profile).toMatchObject({
      fullName: "Jordan Avery",
      email: "jordan.avery@example.com",
      seniority: "senior",
      yearsOfExperience: 9,
      phone: null,
    });
  });

  it("splits skills on commas and new lines, without duplicates", () => {
    const profile = profileFromForm(form({ skills: "TypeScript, React\nReact\n  SQL " }));

    expect(profile.skills).toEqual(["TypeScript", "React", "SQL"]);
  });

  it("keeps commas inside certifications, which are one per line", () => {
    const profile = profileFromForm(
      form({ certifications: "Registered Nurse, Example Council\nBasic Life Support" }),
    );

    expect(profile.certifications).toEqual([
      "Registered Nurse, Example Council",
      "Basic Life Support",
    ]);
  });

  it("collects roles and drops rows left blank", () => {
    const profile = profileFromForm(
      form({
        "roles.0.title": "Engineer",
        "roles.0.employer": "Brightpath Labs",
        "roles.0.startDate": "2021",
        "roles.0.endDate": "Present",
        "roles.0.highlights": "Led a team\n\nCut costs",
        "roles.1.title": "",
        "roles.1.employer": "",
        "roles.1.startDate": "",
        "roles.1.endDate": "",
        "roles.1.highlights": "",
      }),
    );

    expect(profile.roles).toEqual([
      {
        title: "Engineer",
        employer: "Brightpath Labs",
        startDate: "2021",
        endDate: "Present",
        highlights: ["Led a team", "Cut costs"],
      },
    ]);
  });

  it("ignores a level or a number of years that makes no sense", () => {
    const profile = profileFromForm(form({ seniority: "wizard", yearsOfExperience: "-3" }));

    expect(profile.seniority).toBeNull();
    expect(profile.yearsOfExperience).toBeNull();
  });
});
