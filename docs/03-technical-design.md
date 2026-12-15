# 03 — Technical design

This describes how to build what [02-product-requirements.md](02-product-requirements.md) asks for. Requirement numbers (R1, R2, …) refer to that document.

## 1. Overview

```mermaid
flowchart TB
    subgraph Onboarding
        R[Resume file] --> P[Resume parser]
        P --> PR[(Profile)]
        Q[Questionnaire] --> AB[(Answer bank)]
    end
    subgraph Background run
        F[Job ingester] --> J[(Jobs)]
        J --> M[Matcher]
        PR --> M
        AB --> M
        M --> AQ[Apply queue]
        AQ --> AG[Application agent]
        PR --> AG
        AB --> AG
        AG --> S[Submitted]
        AG --> K[Parked]
    end
    S --> D[Dashboard]
    K --> D
    D -- later answers --> AB
```

Five components, one database, one dashboard.

## 2. Components

### 2.1 Resume parser (R1–R4)
- Extract text from PDF or DOCX. Fall back to sending the PDF itself to the model if text extraction is poor (scanned or heavily designed resumes).
- Send the text to the OpenAI API with a fixed JSON schema (structured outputs) and get back a structured profile: contact, roles (title, employer, dates, bullet points), education, skills, certifications, languages, seniority estimate and reason.
- Model: a stronger model for parsing and drafting, a small cheap one for scoring and field sorting. Pick the exact models from OpenAI's current list when building.
- Store both the original file (needed for upload to forms) and the structured profile.

### 2.2 Job ingester (R5, R9)
Reads the public job feeds. All three were checked on 14 December 2026 and returned live data without a key.

| Platform | Feed address | Notes |
|---|---|---|
| Greenhouse | `https://boards-api.greenhouse.io/v1/boards/{company}/jobs` | Adding `?content=true` returns descriptions. A single job with `?questions=true` returns its form questions (**checked live**: 14 questions with labels, types and required flags). This lets the agent classify a Greenhouse form, and park risky jobs, before opening a browser |
| Lever | `https://api.lever.co/v0/postings/{company}?mode=json` | An EU host also exists |
| Ashby | `https://api.ashbyhq.com/posting-api/job-board/{company}` | Can include pay when the employer publishes it |

- Each feed is per company, so version 1 needs a **list of company board names**. Start with a hand-made list of 50–100 companies relevant to the team's field; automatic discovery comes later.
- Convert every job to one common shape: id, platform, company, title, location, remote flag, description, pay (if any), apply link, date first seen.
- Remove duplicates by platform + job id. Refresh once or twice a day.

### 2.3 Matcher (R6–R8)
Two steps, cheap first:
1. **Hard filters** in plain code: location and remote preference, work eligibility, minimum pay (when pay is published), excluded companies, already applied.
2. **Scoring** with the AI model: profile + job description in, a score from 0 to 100 and a two-sentence reason out. Jobs at or above the threshold go into the apply queue, best first.

To keep cost down, pre-filter by job title keywords before scoring, and score in batches.

### 2.4 Application agent (R10–R13, R17)

**Why a browser and not an API:** the official endpoints for submitting an application need the employer's private key (confirmed for Greenhouse and Ashby). The public application web page is the only route open to a candidate, so the agent fills it in like a person would.

Steps for each job:
1. Open the apply page in a Playwright-controlled browser.
2. Read every field: label, type (text, dropdown, checkbox, file upload), options, whether required.
3. **Classify** each field using the answer policy:
   - *Known* → look up in the profile or answer bank.
   - *Draftable* → ask the AI model to write the answer using only the resume and job description.
   - *Demographic* → answer bank, default "prefer not to say".
   - *Risky* or unclear → mark the job as parked, record the question, stop this job.
4. If nothing is risky, fill the form, upload the resume file, and take a screenshot.
5. In dry-run mode stop here. Otherwise submit, confirm the success page, and save the log.
6. On a CAPTCHA, login wall, error or unknown page: park the job with the reason. **Never try to solve or bypass a CAPTCHA.**

Design notes:
- Write one small adapter per platform (Greenhouse, Lever, Ashby) for finding fields and the submit button, because each has a consistent layout. Keep the classification and answering logic shared.
- Field classification is the highest-risk step. Use a rule list first (keywords such as "clearance", "licence", "convicted", "years of experience with") and the model second; if either says risky, it is risky.
- Space applications out with random gaps and honour the daily cap.
- Save answers the user gives later to parked questions into the answer bank, so the same question is *known* next time.

### 2.5 Dashboard (R14–R16)
A simple local web page with four views: profile and questionnaire, submitted applications (with the answer log and screenshot), parked jobs (with the question that caused it), and settings (pause, daily cap, threshold, delete all data).

## 3. Data stored

| Table | Contents |
|---|---|
| `user`, `session`, `account`, `verification`, `rate_limit` | Better Auth: people, their sessions and password hashes |
| `profile` | Structured resume data, path to the original file. One per person |
| `answers` | Question pattern → answer, source (questionnaire or added later). Per person |
| `companies` | Platform and board name for each company to watch |
| `jobs` | Normalised job postings. Shared: they are public |
| `job_matches` | Per person and job: filter verdict, match score and reason |
| `applications` | Person, job, status (submitted / parked / failed / dry-run), timestamp, park reason |
| `application_answers` | Every question and the answer given, per application |

## 4. Suggested tools

| Need | Suggestion | Why |
|---|---|---|
| Starting point | `devharunah/claude-nextjs-supabase-template` | Next.js 16, tests, CI and the Claude Code harness already set up. Its Supabase client files, packages and env vars are removed |
| Web app | Next.js 16 (App Router, React 19, strict TypeScript), Tailwind CSS v4 | Upload, questionnaire and dashboard |
| Database | Neon (Postgres) through Drizzle and the Neon serverless driver, which works from Cloudflare Workers | Tables in section 3. The Neon CLI (`neon`, version 9.15.0) is installed and signed in on the development machine. Database branches give each feature or test run its own copy |
| Sign-in | Better Auth, email and password, users in the same Neon database. Password-reset email through Resend | Neon is a database only, so auth lives in the app. Email verification is off until a sending domain is verified |
| File storage | Cloudflare R2, private bucket | Resumes and screenshots. Comes with the hosting. Both the web app and the worker need access |
| Hosting | Cloudflare Workers, using the OpenNext adapter (`@opennextjs/cloudflare`) and `wrangler` | Deploys the Next.js web app. The template's `deploy.yml` workflow is where the deploy step goes. Cron Triggers can start the daily job refresh |
| Worker hosting | A scheduled GitHub Actions job (`apply.yml`, every 30 minutes) runs `pnpm worker` against the live app; a laptop still works for local runs | Free for a public repository. Each run stops taking forms after 25 minutes, inside a 40-minute limit. A data-centre browser may meet more CAPTCHAs, which park the job |
| AI | OpenAI API through the `openai` TypeScript package, with structured outputs | Parsing, scoring, classification, drafting |
| Application agent | A separate Node worker using Playwright | Form filling takes minutes and needs a full browser, which does not suit short-lived Next.js server functions. Same repo, same language |
| Queue | An `applications` row with a status column, polled by the worker. People take turns; each has their own pause and daily limit | Enough for a small group; no extra service |
| Quality | Biome, ESLint, Jest, Playwright tests, GitHub Actions (`pnpm verify`) | All in the template |

**Claude Code harness.** The template's `.claude/` folder has 9 subagents, 15 slash commands, 10 skills and session hooks. Use `/plan` at the start of each phase, `/tdd` for the parser, matcher and field classifier, `/e2e` for the screens, the security-reviewer subagent for anything touching personal data, and `/verify` before every push.

**Two gaps in the template** (checked 14 December 2026):
- It has no design skill. Copy one `DESIGN.md` from the `awesome-design-md` repo into the project so every screen follows one look.
- It has no MCP servers configured. Add a `.mcp.json` with Neon and Playwright.

## 5. Privacy and safety

- Data lives in the team's Neon database. Only the resume text and job descriptions are sent to OpenAI.
- Every query filters by the signed-in user on the server, and the file storage is private; the data includes work-eligibility and demographic answers.
- Keep the OpenAI key, the Neon connection string and the storage token in environment files that are never committed. Only the worker and the server use them, never the browser.
- "Delete all my data" removes the user's rows, the resume file and all screenshots.
- Log every submitted answer so the user can always see what was said in their name.

## 6. Known technical risks

| Risk | Effect | Mitigation |
|---|---|---|
| Forms change layout | Agent fails on a platform | Per-platform adapters, dry-run tests against live forms each week |
| CAPTCHAs on apply pages | More jobs parked | Park and report; measure the rate early in phase 3 |
| Custom questions vary widely | Low completion rate | Answer bank grows as the user resolves parked questions |
| Model drafts something untrue | False statement to an employer | Resume-only grounding, risky-field rule list, full answer log |
| Platform terms forbid automated submissions | Applications discarded or blocked | Read each platform's terms before phase 4; keep volume low |
| AI cost | Bills grow with job volume | Keyword pre-filter, cheaper model for scoring, batch requests |
