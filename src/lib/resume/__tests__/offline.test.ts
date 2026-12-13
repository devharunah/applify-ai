import { readFileSync } from "node:fs";

import { profileSchema } from "@/lib/profile/schema";

import { parseResumeOffline } from "../offline";

const NOW = new Date("2026-12-14T00:00:00Z");
const parse = (name: string) =>
  parseResumeOffline(readFileSync(`fixtures/resumes/${name}.txt`, "utf8"), NOW);

describe("parseResumeOffline", () => {
  it("reads a senior engineer's resume", () => {
    const profile = parse("01-senior-engineer");

    expect(profile).toMatchObject({
      fullName: "Jordan Avery",
      headline: "Senior Software Engineer",
      email: "jordan.avery@example.com",
      phone: "+1 555 0100",
      location: "Nairobi, Kenya",
      yearsOfExperience: 9,
      seniority: "senior",
    });
    expect(profile.links).toEqual([
      "linkedin.com/in/jordan-avery-example",
      "github.com/jordan-avery-example",
    ]);
    expect(profile.roles).toHaveLength(2);
    expect(profile.roles[0]).toMatchObject({
      title: "Senior Software Engineer",
      employer: "Brightpath Labs",
      startDate: "March 2021",
      endDate: "Present",
    });
    expect(profile.roles[0]?.highlights).toHaveLength(3);
    expect(profile.roles[1]).toMatchObject({
      title: "Software Engineer",
      employer: "Kestrel Systems",
    });
    expect(profile.education[0]).toMatchObject({
      degree: "BSc Computer Science",
      school: "Example University",
      endDate: "2017",
    });
    expect(profile.skills).toEqual([
      "TypeScript",
      "JavaScript",
      "React",
      "Next.js",
      "Node.js",
      "PostgreSQL",
      "Python",
      "Docker",
      "AWS",
      "Git",
    ]);
    expect(profile.certifications).toEqual(["AWS Certified Developer - Associate"]);
    expect(profile.languages).toEqual(["English (fluent)", "Swahili (fluent)", "French (basic)"]);
  });

  it("reads a junior analyst's resume with bullet separators and 'at'", () => {
    const profile = parse("02-junior-analyst");

    expect(profile).toMatchObject({
      fullName: "Priya Raman",
      email: "priya.raman@example.com",
      location: "Leeds, United Kingdom",
      seniority: "junior",
      yearsOfExperience: 1,
    });
    expect(profile.roles[0]).toMatchObject({
      title: "Junior Data Analyst",
      employer: "Northwind Retail",
      startDate: "Sep 2025",
    });
    expect(profile.roles[0]?.highlights).toHaveLength(2);
    expect(profile.skills).toEqual(["SQL", "Python", "Power BI", "Excel"]);
    expect(profile.languages).toEqual(["English", "Tamil"]);
  });

  it("reads a nurse's resume with dates on the heading line", () => {
    const profile = parse("03-nurse");

    expect(profile).toMatchObject({
      fullName: "Samuel Okello",
      headline: "Registered Nurse",
      email: "samuel.okello@example.org",
      location: "Kampala, Uganda",
      yearsOfExperience: 7,
      seniority: "senior",
    });
    expect(
      profile.roles.map((role) => [role.title, role.employer, role.startDate, role.endDate]),
    ).toEqual([
      ["Registered Nurse", "Lakeside General Hospital", "2022", "Present"],
      ["Staff Nurse", "Hillview Clinic", "2019", "2022"],
    ]);
    expect(profile.certifications).toEqual([
      "Registered Nurse, Uganda Nurses and Midwives Council",
      "Basic Life Support",
    ]);
    expect(profile.skills).toEqual(["Patient care", "Triage", "Wound care", "Record keeping"]);
    expect(profile.education[0]).toMatchObject({ degree: "Diploma in Nursing", endDate: "2018" });
  });

  it("reads a marketing lead's resume and takes the level from the title", () => {
    const profile = parse("04-marketing-lead");

    expect(profile).toMatchObject({
      fullName: "Elena Marković",
      headline: "Marketing Lead",
      email: "elena.markovic@example.com",
      location: "Remote",
      yearsOfExperience: 12,
      seniority: "lead",
    });
    expect(profile.roles.map((role) => role.employer)).toEqual(["Fernhill Foods", "Orbit Travel"]);
    expect(profile.education).toHaveLength(2);
    expect(profile.languages).toEqual(["English", "Serbian", "German"]);
  });

  it("leaves unknowns empty for a student with no jobs", () => {
    const profile = parse("05-no-experience");

    expect(profile).toMatchObject({
      fullName: "Tomás Rivera",
      email: "tomas.rivera@example.com",
      phone: null,
      location: null,
      roles: [],
      yearsOfExperience: null,
      seniority: null,
    });
    expect(profile.skills).toEqual(["Java", "Python", "Git", "Linux"]);
    expect(profile.education[0]).toMatchObject({ field: "Software Engineering", endDate: "2029" });
  });

  it("never lists a skill that is not written in the resume", () => {
    for (const name of [
      "01-senior-engineer",
      "02-junior-analyst",
      "03-nurse",
      "04-marketing-lead",
      "05-no-experience",
    ]) {
      const text = readFileSync(`fixtures/resumes/${name}.txt`, "utf8");
      for (const skill of parse(name).skills) {
        expect(text).toContain(skill);
      }
    }
  });

  it("always returns a valid profile, even for nonsense", () => {
    expect(profileSchema.safeParse(parseResumeOffline("")).success).toBe(true);
    expect(profileSchema.safeParse(parseResumeOffline("%%%\n\n???")).success).toBe(true);
  });
});
