# 02 — Product requirements

## 1. Goal

A person uploads their resume, answers one short questionnaire, and the app finds well-matched jobs and submits the applications for them. After onboarding, the app never stops to ask a question.

## 2. Non-goals for version 1

- Applying through LinkedIn, Indeed or any site that needs the user's login.
- Rewriting the resume or inventing experience.
- Solving or bypassing CAPTCHAs.
- Interview preparation, networking messages or recruiter outreach.
- A mobile app.

## 3. User journey

```mermaid
flowchart LR
    A[Upload resume] --> B[App builds profile]
    B --> C[User confirms profile]
    C --> D[One-time questionnaire]
    D --> E[App finds and scores jobs]
    E --> F{Above match threshold?}
    F -- No --> G[Ignored]
    F -- Yes --> H[App fills the form]
    H --> I{Every answer safe?}
    I -- Yes --> J[Submitted]
    I -- No --> K[Parked for later review]
    J --> L[Dashboard]
    K --> L
```

1. **Upload** — PDF or Word resume.
2. **Profile** — the app extracts contact details, work history, education, skills and an estimated seniority level, and shows them for a one-time check.
3. **Questionnaire** — the questions in section 4, asked once.
4. **Run** — the app works in the background: finds jobs, scores them, applies.
5. **Dashboard** — what was submitted, what was parked and why, what was skipped.

## 4. The one-time questionnaire

These are the questions application forms ask most often that a resume does not answer.

| Group | Questions |
|---|---|
| Work eligibility | Countries where you can legally work; whether you need visa sponsorship now or later |
| Location | Preferred cities or countries; remote, hybrid or on-site; willing to relocate; willing to travel |
| Role | Job titles or families wanted; seniority range; full-time, part-time or contract |
| Pay | Minimum acceptable salary and currency; what to answer when asked for an expected salary |
| Availability | Notice period or earliest start date |
| Exclusions | Companies or industries never to apply to (including current employer) |
| Links | LinkedIn, portfolio, GitHub or website |
| Standard yes/no | Over 18; previously worked at or applied to the company (default "no" unless listed); agree to background check |
| Optional demographics | Gender, ethnicity, veteran and disability status — each defaults to **"prefer not to say"** unless the user chooses otherwise |
| Limits | Maximum applications per day; minimum match score |

The user can edit these answers at any time. Editing is always the user's choice; the app never prompts for it mid-run.

## 5. Requirements

### Resume and profile
- R1. Accept PDF and DOCX resumes.
- R2. Extract a structured profile: contact details, roles with dates, education, skills, certifications, languages.
- R3. Estimate seniority (for example junior / mid / senior / lead) with a one-line reason.
- R4. Let the user correct the profile once before the first run.

### Finding and matching jobs
- R5. Pull open jobs from Greenhouse, Lever and Ashby company boards.
- R6. Apply hard filters from the questionnaire first (location, work eligibility, pay, exclusions).
- R7. Score each remaining job from 0 to 100 against the profile, with a short written reason.
- R8. Only apply to jobs at or above the user's minimum score (default 75).
- R9. Never apply to the same job twice.

### Applying
- R10. Fill and submit the employer's application form without user involvement.
- R11. Follow the answer policy in section 6 for every field.
- R12. Respect the daily cap (default 15) and space applications out.
- R13. If a CAPTCHA, login wall or unexpected page appears, park the job and move on.

### Record and control
- R14. Keep a log per application: job, date, every question and the answer given, and a screenshot of the completed form.
- R15. Show parked jobs with the exact question that caused the parking. The user may answer it later; the answer is saved for future forms.
- R16. Provide a pause button and a "delete all my data" action.
- R17. A dry-run mode that fills forms but never submits, for testing and for the demo.

## 6. Answer policy

This is the rule that makes "ask once" safe.

| Type of field | Example | What the app does |
|---|---|---|
| **Known** — answered by the profile or questionnaire | Name, email, sponsorship, notice period | Fills it in exactly |
| **Draftable** — open text about the user's real experience | "Why do you want this role?", "Describe a project you led" | AI writes it using only facts from the resume and the job description |
| **Risky** — legal or factual, and not covered | Security clearance, a specific licence, criminal record, "have you used X for 5+ years?" when the resume does not say | **Parks the job.** Never guesses |
| **Demographic** | Gender, ethnicity | Uses the questionnaire answer, default "prefer not to say" |

Rules that apply everywhere:
- Never state a skill, qualification or number of years that is not supported by the resume.
- When unsure which type a field is, treat it as risky.
- Parking a job never stops the run.

## 7. Success measures

| Measure | Target for the demo |
|---|---|
| Profile fields extracted correctly | 90% or more on test resumes |
| Applications completed with no user input | 70% or more of attempted jobs |
| Jobs parked rather than guessed | 100% of risky fields |
| Wrong factual answers submitted | Zero |
| User questions asked after onboarding | Zero |

## 8. Scope

| Version 1 | Later |
|---|---|
| One user, running on their own computer | Many users, hosted service |
| Greenhouse, Lever, Ashby | Workday, SmartRecruiters, Workable |
| Company list supplied or seeded by the team | Automatic discovery through a job-search API |
| Simple dashboard | Email summaries, reply tracking, interview scheduling |
| One resume | Tailored resume or cover letter per job |
