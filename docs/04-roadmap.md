# 04 — Roadmap

Each phase ends with something that can be shown. Durations assume a small group working part-time; adjust to the assignment deadline.

## Phases

| Phase | What gets built | Done when | Rough time |
|---|---|---|---|
| 0. Sign-off | Group reviews these four documents, agrees scope and tools | Scope and tool choices written down | 2–3 days |
| 1. Resume to profile | Resume upload, parser, profile check screen, questionnaire | Five different test resumes produce correct profiles | 1 week |
| 2. Find and match | Job ingester for the three platforms, hard filters, scoring | A ranked list of real jobs with reasons for one test profile | 1 week |
| 3. Dry-run applying | Greenhouse adapter, field classifier, answer policy, screenshots | Forms filled correctly on 10 real Greenhouse jobs, nothing submitted | 1–2 weeks |
| 4. Real applying | Submission, parked queue, answer log, dashboard, daily cap | End-to-end run with real submissions on jobs a group member genuinely wants | 1 week |
| 5. More platforms | Lever and Ashby adapters | Same test as phase 3 on each | 1 week |
| Later | Workday, automatic company discovery, tailored cover letters, hosted multi-user version | — | — |

Before phase 4, read the terms of use of each careers platform and decide as a group whether to submit for real or keep the demo in dry-run.

## Suggested roles

| Role | Owns |
|---|---|
| Product lead | Requirements, questionnaire wording, demo script |
| AI lead | Resume parsing, scoring and drafting prompts, answer policy tests |
| Automation lead | Playwright agent and platform adapters |
| Data and backend | Job ingester, database, scheduling |
| Dashboard and QA | Dashboard, test resumes, checking the answer logs |

One person can hold more than one role.

## Demo script (about five minutes)

1. State the problem in one sentence and show how much is retyped on a typical form.
2. Upload a sample resume; show the extracted profile and seniority estimate.
3. Fill in the questionnaire once.
4. Show the ranked job list with match reasons.
5. Run the agent in dry-run on two jobs with the browser visible: one that completes, one that gets parked.
6. Open the dashboard: the answer log for the completed one, the exact question for the parked one.
7. Close with what makes it different: ask once, quality over volume, never guesses, full record.

Use a sample resume and dry-run for the live demo so nothing real is submitted in front of an audience.

## Risk register

| Risk | Likelihood | Impact | Plan |
|---|---|---|---|
| Forms harder to automate than expected | Medium | High | Start with Greenhouse only; keep dry-run as the fallback demo |
| CAPTCHAs block most submissions | Medium | High | Measure in phase 3; if high, present as assisted apply with one-click submit |
| A wrong answer is submitted | Low | High | Answer policy, rule list for risky fields, review logs after every test run |
| Platform terms prohibit automated submissions | Medium | Medium | Check terms before phase 4; stay in dry-run if unclear |
| AI costs more than expected | Low | Low | Pre-filter jobs, use the cheaper model for scoring |
| Scope creep | High | Medium | Anything not in the version 1 column of the requirements waits |
| Personal data leaks from a shared repository | Low | High | Never commit resumes, the database or keys; use sample data in the repo |

## Open decisions for the group

- Real submissions or dry-run only for the assignment?
- Which `DESIGN.md` from `awesome-design-md` sets the look of the app? (Tools are decided: Next.js, Neon, the OpenAI API, and Cloudflare for hosting and file storage.)
- Sign-in, now that Supabase is out: Better Auth is suggested.
- Where the form-filling worker runs after the demo: a laptop, or Cloudflare Browser Rendering once tested.
- Which 50–100 companies go on the starting list?
- Whose resume is used for testing, and is a made-up sample resume needed?
