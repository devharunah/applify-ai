import Link from "next/link";

import { Card, Notice, PageHeader, buttonClass, inputClass } from "@/components/ui";
import { requireUser } from "@/lib/auth/current-user";
import { getDb } from "@/lib/db";
import { getProfile } from "@/lib/profile/repo";
import { SENIORITY_LEVELS } from "@/lib/profile/schema";

export const dynamic = "force-dynamic";

function Field({
  label,
  name,
  value,
  type = "text",
}: {
  label: string;
  name: string;
  value: string | number | null;
  type?: string;
}) {
  return (
    <label className="grid gap-1.5 text-sm text-ink-muted">
      {label}
      <input type={type} name={name} defaultValue={value ?? ""} className={inputClass} />
    </label>
  );
}

function Area({
  label,
  name,
  value,
  rows = 3,
  hint,
}: {
  label: string;
  name: string;
  value: string;
  rows?: number;
  hint?: string;
}) {
  return (
    <label className="grid gap-1.5 text-sm text-ink-muted">
      {label}
      <textarea name={name} defaultValue={value} rows={rows} className={inputClass} />
      {hint ? <span className="text-xs text-ink-tertiary">{hint}</span> : null}
    </label>
  );
}

export default async function ProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; uploaded?: string }>;
}) {
  const { saved, uploaded } = await searchParams;
  const { id: userId } = await requireUser();
  const current = await getProfile(await getDb(), userId);

  if (!current) {
    return (
      <>
        <PageHeader
          title="Your profile"
          lead="Upload a resume first and your profile appears here."
        />
        <Link href="/resume" className={buttonClass}>
          Upload your resume
        </Link>
      </>
    );
  }

  const { data } = current;
  // One spare blank row each, so a missing role or school can be added.
  const roles = [
    ...data.roles,
    { title: "", employer: "", startDate: null, endDate: null, highlights: [] },
  ];
  const education = [...data.education, { school: "", degree: null, field: null, endDate: null }];

  return (
    <>
      <PageHeader
        title="Your profile"
        lead="This is what the app read from your resume. Fix anything that is off, then save. It never adds skills you have not listed."
      />

      {uploaded ? (
        <Notice tone="success">Resume uploaded. Check what was read below.</Notice>
      ) : null}
      {saved ? <Notice tone="success">Profile saved.</Notice> : null}
      {current.parseMethod === "offline" ? (
        <Notice tone="warn">
          Read with basic rules because no OpenAI key is set, so check it carefully.
        </Notice>
      ) : null}
      {current.parseMethod === "ai_failed" ? (
        <Notice tone="warn">
          The AI could not be reached, so basic rules read your resume. Check it carefully, or
          upload it again later for a fuller reading.
        </Notice>
      ) : null}
      {!current.confirmedAt ? (
        <Notice tone="neutral">Not confirmed yet. Save to confirm.</Notice>
      ) : null}

      <form action="/api/profile" method="post" className="grid gap-4">
        <Card>
          <h2 className="mb-4 text-base font-medium text-ink">About you</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Full name" name="fullName" value={data.fullName} />
            <Field label="Headline" name="headline" value={data.headline} />
            <Field label="Email" name="email" value={data.email} type="email" />
            <Field label="Phone" name="phone" value={data.phone} />
            <Field label="Location" name="location" value={data.location} />
            <Field
              label="Years of experience"
              name="yearsOfExperience"
              value={data.yearsOfExperience}
              type="number"
            />
            <label className="grid gap-1.5 text-sm text-ink-muted">
              Level
              <select name="seniority" defaultValue={data.seniority ?? ""} className={inputClass}>
                <option value="">Not sure</option>
                {SENIORITY_LEVELS.map((level) => (
                  <option key={level} value={level}>
                    {level}
                  </option>
                ))}
              </select>
            </label>
            <Field label="Why this level" name="seniorityReason" value={data.seniorityReason} />
          </div>
          <div className="mt-4 grid gap-4">
            <Area label="Summary" name="summary" value={data.summary ?? ""} />
            <Area
              label="Links"
              name="links"
              value={data.links.join("\n")}
              rows={2}
              hint="One per line."
            />
          </div>
        </Card>

        <Card>
          <h2 className="mb-4 text-base font-medium text-ink">Skills</h2>
          <div className="grid gap-4">
            <Area
              label="Skills"
              name="skills"
              value={data.skills.join(", ")}
              hint="Separate with commas."
            />
            <Area
              label="Certifications"
              name="certifications"
              value={data.certifications.join("\n")}
              rows={2}
              hint="One per line."
            />
            <Area
              label="Languages"
              name="languages"
              value={data.languages.join(", ")}
              rows={1}
              hint="Separate with commas."
            />
          </div>
        </Card>

        <Card>
          <h2 className="mb-4 text-base font-medium text-ink">Experience</h2>
          <div className="grid gap-6">
            {roles.map((role, index) => (
              <fieldset
                key={`${role.title}-${role.employer}-${index}`}
                className="grid gap-3 border-l-2 border-hairline-strong pl-4"
              >
                <legend className="sr-only">Role {index + 1}</legend>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field
                    label={`Role ${index + 1} title`}
                    name={`roles.${index}.title`}
                    value={role.title}
                  />
                  <Field label="Employer" name={`roles.${index}.employer`} value={role.employer} />
                  <Field label="Start" name={`roles.${index}.startDate`} value={role.startDate} />
                  <Field label="End" name={`roles.${index}.endDate`} value={role.endDate} />
                </div>
                <Area
                  label="Highlights"
                  name={`roles.${index}.highlights`}
                  value={role.highlights.join("\n")}
                  hint="One per line."
                />
              </fieldset>
            ))}
          </div>
        </Card>

        <Card>
          <h2 className="mb-4 text-base font-medium text-ink">Education</h2>
          <div className="grid gap-6">
            {education.map((entry, index) => (
              <fieldset
                key={`${entry.school}-${entry.degree}-${index}`}
                className="grid gap-3 border-l-2 border-hairline-strong pl-4 sm:grid-cols-2"
              >
                <legend className="sr-only">Education {index + 1}</legend>
                <Field
                  label={`School ${index + 1}`}
                  name={`education.${index}.school`}
                  value={entry.school}
                />
                <Field label="Degree" name={`education.${index}.degree`} value={entry.degree} />
                <Field label="Field" name={`education.${index}.field`} value={entry.field} />
                <Field label="Finished" name={`education.${index}.endDate`} value={entry.endDate} />
              </fieldset>
            ))}
          </div>
        </Card>

        <div>
          <button type="submit" className={buttonClass}>
            Save and confirm profile
          </button>
        </div>
      </form>
    </>
  );
}
